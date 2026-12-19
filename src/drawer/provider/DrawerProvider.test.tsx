// Port of packages/react/src/drawer/provider/DrawerProvider.test.tsx
// Solid: `setProps` becomes signals.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Show } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { isJSDOM } from '../../base-utils/testUtils';
import { signal } from '../../base-utils/signal';
import { Drawer } from '..';
import { useDrawerProviderContext } from './DrawerProviderContext';

const manualDrawer = {};
const missingDrawer = {};

// Test files don't load Node types.
interface NodeProcess {
  getBuiltinModule(id: 'node:v8'): { setFlagsFromString: (flags: string) => void };
  getBuiltinModule(id: 'node:vm'): { runInNewContext: (code: string) => () => void };
}

async function collectGarbage() {
  const nodeProcess = process as unknown as NodeProcess;
  nodeProcess.getBuiltinModule('node:v8').setFlagsFromString('--expose-gc');
  const gc = nodeProcess.getBuiltinModule('node:vm').runInNewContext('gc');

  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    gc();
  }
}

function ProviderControls() {
  const context = useDrawerProviderContext();

  if (!context) {
    return null;
  }

  return (
    <>
      <button onClick={() => context.setDrawerOpen(manualDrawer, true)}>Register open</button>
      <button onClick={() => context.setDrawerOpen(manualDrawer, false)}>Register closed</button>
      <button onClick={() => context.removeDrawer(manualDrawer)}>Remove registered</button>
      <button onClick={() => context.removeDrawer(missingDrawer)}>Remove missing</button>
      <button
        onClick={() => context.visualStateStore.set({ swipeProgress: 0.5, frontmostHeight: 120 })}
      >
        Set visual state
      </button>
      <button onClick={() => context.visualStateStore.set({ swipeProgress: 0 })}>
        Clear progress
      </button>
      <button onClick={() => context.visualStateStore.set({ frontmostHeight: 0 })}>
        Clear height
      </button>
      <button
        onClick={() =>
          context.visualStateStore.set({ swipeProgress: Number.NaN, frontmostHeight: Infinity })
        }
      >
        Set invalid visual state
      </button>
    </>
  );
}

describe('<Drawer.Provider />', () => {
  const user = userEvent.setup();
  async function click(name: string) {
    await user.click(screen.getByRole('button', { name }));
    flush();
  }

  it('stays active until every open drawer is closed or removed', () => {
    const [firstOpen, setFirstOpen] = signal(false);
    const [secondOpen, setSecondOpen] = signal(false);
    const [showSecond, setShowSecond] = signal(true);
    render(() => (
      <Drawer.Provider>
        <Drawer.IndentBackground data-testid="background" />
        <Drawer.Root open={firstOpen()}>First drawer</Drawer.Root>
        <Show when={showSecond()}>
          <Drawer.Root open={secondOpen()}>Second drawer</Drawer.Root>
        </Show>
      </Drawer.Provider>
    ));
    const background = screen.getByTestId('background');

    expect(background).toHaveAttribute('data-inactive', '');

    setFirstOpen(true);
    flush();
    expect(background).toHaveAttribute('data-active', '');

    setFirstOpen(false);
    setSecondOpen(true);
    flush();
    expect(background).toHaveAttribute('data-active', '');

    setShowSecond(false);
    flush();
    expect(background).toHaveAttribute('data-inactive', '');
  });

  it('ignores redundant registry updates without disturbing active state', async () => {
    render(() => (
      <Drawer.Provider>
        <Drawer.IndentBackground data-testid="background" />
        <ProviderControls />
      </Drawer.Provider>
    ));
    const background = screen.getByTestId('background');

    await click('Register open');
    expect(background).toHaveAttribute('data-active', '');

    await click('Register open');
    await click('Remove missing');
    expect(background).toHaveAttribute('data-active', '');

    await click('Register closed');
    expect(background).toHaveAttribute('data-inactive', '');

    await click('Remove registered');
    await click('Remove registered');
    expect(background).toHaveAttribute('data-inactive', '');
  });

  // Forcing GC needs V8 access through Node, so this only runs in jsdom.
  it.skipIf(!isJSDOM)('releases closed drawers once they are removed', async () => {
    const drawerRefs: WeakRef<object>[] = [];

    function RegisterClosedDrawers() {
      const context = useDrawerProviderContext()!;
      return (
        <button
          onClick={() => {
            for (let i = 0; i < 10; i += 1) {
              const drawer = {};
              drawerRefs.push(new WeakRef(drawer));
              context.setDrawerOpen(drawer, false);
              context.removeDrawer(drawer);
            }
          }}
        >
          Register closed drawers
        </button>
      );
    }

    render(() => (
      <Drawer.Provider>
        <RegisterClosedDrawers />
      </Drawer.Provider>
    ));

    await click('Register closed drawers');
    expect(drawerRefs).toHaveLength(10);

    await collectGarbage();

    expect(drawerRefs.filter((ref) => ref.deref() !== undefined)).toHaveLength(0);
  });

  it('synchronizes and restores visual state on Drawer.Indent', async () => {
    const [showIndent, setShowIndent] = signal(true);
    render(() => (
      <Drawer.Provider>
        <Show when={showIndent()}>
          <Drawer.Indent data-testid="indent" />
        </Show>
        <ProviderControls />
      </Drawer.Provider>
    ));
    const indent = screen.getByTestId('indent');

    await click('Set visual state');
    expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('0.5');
    expect(indent.style.getPropertyValue('--drawer-height')).toBe('120px');

    await click('Clear progress');
    expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('0');
    expect(indent.style.getPropertyValue('--drawer-height')).toBe('120px');

    await click('Clear height');
    expect(indent.style.getPropertyValue('--drawer-height')).toBe('');

    await click('Set invalid visual state');
    expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('0');
    expect(indent.style.getPropertyValue('--drawer-height')).toBe('');

    await click('Set visual state');
    setShowIndent(false);
    flush();
    expect(indent.style.getPropertyValue('--drawer-swipe-progress')).toBe('0');
    expect(indent.style.getPropertyValue('--drawer-height')).toBe('');
  });

  it('allows indent parts to render without a provider', () => {
    render(() => (
      <>
        <Drawer.Indent data-testid="indent" />
        <Drawer.IndentBackground data-testid="background" />
      </>
    ));

    expect(screen.getByTestId('indent')).toHaveAttribute('data-inactive', '');
    expect(screen.getByTestId('background')).toHaveAttribute('data-inactive', '');
  });
});
