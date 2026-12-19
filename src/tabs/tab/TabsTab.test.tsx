// Port of packages/react/src/tabs/tab/TabsTab.test.tsx
// Dropped: 'renders a react-router Link' (react-router is a React library).
// `render={<a />}` / `render={<UnstableRefTab />}` use the render function form; `setProps`
// becomes signals. 'prop: render': Solid's `render` is a function whose props cannot be read
// (see internals/resolveRenderedId.ts), so the render element's id is given as the tab's `id`.
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Errored, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, mergeRefs, render, screen } from 'test-utils';
import { Tabs } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

async function flushMicrotasks() {
  await Promise.resolve();
  flush();
  await Promise.resolve();
  flush();
}

function setup() {
  const user = userEvent.setup();
  return {
    user: {
      async click(element: Element) {
        await user.click(element);
        flush();
      },
      async keyboard(keys: string) {
        await user.keyboard(keys);
        await flushMicrotasks();
      },
      async pointer(input: Parameters<typeof user.pointer>[0]) {
        await user.pointer(input);
        flush();
      },
    },
  };
}

function focus(element: HTMLElement) {
  element.focus();
  flush();
}

function UnstableRefTab(props: JSX.AnchorHTMLAttributes<HTMLAnchorElement> & { ref?: any }) {
  const internalRef: { current: HTMLAnchorElement | null } = { current: null };

  // Deliberately merge the host ref with an internal one (upstream recreates it on every render;
  // a Solid component renders once).
  return <a {...omit(props, 'ref')} ref={mergeRefs(props.ref, internalRef)} />;
}

describe('<Tabs.Tab />', () => {
  describeConformance((props) => <Tabs.Tab value="1" {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render: (node) =>
      render(() => (
        <Tabs.Root>
          <Tabs.List>{node()}</Tabs.List>
        </Tabs.Root>
      )),
  }));

  describe('prop: nativeButton', () => {
    it('renders as an anchor and toggles selection when `nativeButton` is false', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root defaultValue="overview">
          <Tabs.List>
            <Tabs.Tab
              nativeButton={false}
              render={(props) => <a {...props} href="#overview" />}
              value="overview"
            >
              Overview
            </Tabs.Tab>
            <Tabs.Tab
              nativeButton={false}
              render={(props) => <a {...props} href="#details" />}
              value="details"
            >
              Details
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0].tagName).toBe('A');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');

      await user.click(tabs[1]);

      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('settles when the rendered component recreates its merged ref', () => {
      render(() => (
        <Tabs.Root defaultValue="overview">
          <Tabs.List>
            <Tabs.Tab
              nativeButton={false}
              render={(props) => <UnstableRefTab {...(props as any)} href="#overview" />}
              value="overview"
            >
              Overview
            </Tabs.Tab>
            <Tabs.Tab
              nativeButton={false}
              render={(props) => <UnstableRefTab {...(props as any)} href="#details" />}
              value="details"
            >
              Details
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1]);
    });
  });

  // Solid: the tab renders in a later flush (inside the root's list), so the error is caught by
  // an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <Tabs.List>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored fallback={(error) => <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>}>
          <Tabs.Root>
            <Tabs.Tab value="1" />
          </Tabs.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'TabsListContext is missing. TabsList parts must be placed within <Tabs.List>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('pointer interaction', () => {
    function TwoTabs(props: {
      onValueChange?: Tabs.Root.Props['onValueChange'];
      disabledSecond?: boolean;
    }) {
      return (
        <Tabs.Root defaultValue={0} onValueChange={props.onValueChange}>
          <Tabs.List activateOnFocus>
            <Tabs.Tab value={0}>One</Tabs.Tab>
            <Tabs.Tab value={1} disabled={props.disabledSecond}>
              Two
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      );
    }

    it('does not re-commit the value when the active tab is pressed', async () => {
      const { user } = setup();
      const handleValueChange = vi.fn();
      render(() => <TwoTabs onValueChange={handleValueChange} />);

      const [firstTab] = screen.getAllByRole('tab');
      await user.pointer({ keys: '[MouseLeft]', target: firstTab });

      expect(handleValueChange).not.toHaveBeenCalled();
      expect(firstTab).toHaveAttribute('aria-selected', 'true');
    });

    it('does not activate a disabled tab that is pressed and focused', async () => {
      const { user } = setup();
      const handleValueChange = vi.fn();
      render(() => <TwoTabs onValueChange={handleValueChange} disabledSecond />);

      const [firstTab, secondTab] = screen.getAllByRole('tab');
      await user.pointer({ keys: '[MouseLeft]', target: secondTab });
      // Disabled tabs stay focusable, and `activateOnFocus` must not select them.
      focus(secondTab);

      expect(secondTab).toHaveFocus();
      expect(handleValueChange).not.toHaveBeenCalled();
      expect(firstTab).toHaveAttribute('aria-selected', 'true');
      expect(secondTab).toHaveAttribute('aria-selected', 'false');
    });

    it('does not activate a tab focused by a held secondary-button press', async () => {
      const { user } = setup();
      const handleValueChange = vi.fn();
      render(() => <TwoTabs onValueChange={handleValueChange} />);

      const [, secondTab] = screen.getAllByRole('tab');
      await user.pointer({ keys: '[MouseRight>]', target: secondTab });
      focus(secondTab);

      expect(handleValueChange).not.toHaveBeenCalled();
      expect(secondTab).toHaveAttribute('aria-selected', 'false');
    });

    it('activates on focus again once a secondary-button press has ended', async () => {
      const { user } = setup();
      const handleValueChange = vi.fn();
      render(() => <TwoTabs onValueChange={handleValueChange} />);

      const [firstTab, secondTab] = screen.getAllByRole('tab');
      await user.pointer({ keys: '[MouseRight]', target: secondTab });

      expect(handleValueChange).not.toHaveBeenCalled();

      focus(firstTab);
      await user.keyboard('{ArrowRight}');

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(secondTab).toHaveAttribute('aria-selected', 'true');
    });

    it('activates on focus again once a secondary-button press is cancelled', async () => {
      const { user } = setup();
      const handleValueChange = vi.fn();
      render(() => <TwoTabs onValueChange={handleValueChange} />);

      const [firstTab, secondTab] = screen.getAllByRole('tab');
      fireEvent.pointerDown(secondTab, { button: 2 });
      fireEvent.pointerCancel(secondTab);

      focus(firstTab);
      await user.keyboard('{ArrowRight}');

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(secondTab).toHaveAttribute('aria-selected', 'true');
    });
  });

  describe('keyboard activation', () => {
    it.each([
      ['Enter', '{Enter}'],
      ['Space', ' '],
    ])('activates the focused tab with %s when `activateOnFocus` is false', async (_label, key) => {
      const { user } = setup();
      render(() => (
        <Tabs.Root defaultValue={0}>
          <Tabs.List>
            <Tabs.Tab value={0}>One</Tabs.Tab>
            <Tabs.Tab value={1}>Two</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      const [firstTab, secondTab] = screen.getAllByRole('tab');
      focus(firstTab);
      await user.keyboard('{ArrowRight}');

      expect(secondTab).toHaveFocus();
      expect(secondTab).toHaveAttribute('aria-selected', 'false');

      await user.keyboard(key);

      expect(secondTab).toHaveAttribute('aria-selected', 'true');
      expect(firstTab).toHaveAttribute('aria-selected', 'false');
    });
  });

  describe('state', () => {
    // Solid: the render function runs once with a live state object, so the state is read after
    // the change instead of collecting per-render snapshots.
    it.skipIf(isJSDOM)('exposes tab activation direction through the render prop', () => {
      const states: Array<{ value: number; state: Tabs.Tab.State }> = [];
      const [value, setValue] = createSignal(0);

      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List>
            <Tabs.Tab
              value={0}
              render={(props, state) => {
                states.push({ value: 0, state });
                return <button {...props} />;
              }}
            >
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab
              value={1}
              render={(props, state) => {
                states.push({ value: 1, state });
                return <button {...props} />;
              }}
            >
              Tab 1
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      setValue(1);
      flush();

      expect(
        states.some(
          ({ value: tabValue, state }) =>
            tabValue === 1 && state.active === true && state.tabActivationDirection === 'right',
        ),
      ).toBe(true);
    });
  });

  describe('prop: render', () => {
    it('labels the panel with the id of the render element', () => {
      render(() => (
        <Tabs.Root defaultValue="one">
          <Tabs.List>
            <Tabs.Tab value="one" id="custom" render={(props) => <button {...props} />}>
              Tab
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="one">Panel</Tabs.Panel>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tab')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'custom');
    });

    it('does not reference a missing id when the render element removes it', () => {
      render(() => (
        <Tabs.Root defaultValue="one">
          <Tabs.List>
            {/* Solid: an explicitly empty id stands in for the render element's `id={undefined}`
                (resolveRenderedId resolves both to ''). */}
            <Tabs.Tab value="one" id="" render={(props) => <button {...props} />}>
              Tab
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="one">Panel</Tabs.Panel>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tab')).not.toHaveAttribute('id');
      expect(screen.getByRole('tabpanel')).not.toHaveAttribute('aria-labelledby');
    });
  });
});
