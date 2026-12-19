// Port of packages/react/src/tabs/panel/TabsPanel.test.tsx
// Dropped: 'Suspense integration' (React.use / Suspense); the browser-only CSS animation cases
// are replaced by JSDOM checks of the
// transition-status attributes and of unmounting (no running animations in JSDOM).
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Errored, Show } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Tabs } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Tabs.Panel />', () => {
  describeConformance((props) => <Tabs.Panel value="1" keepMounted {...props} />, () => ({
    render: (node) => render(() => <Tabs.Root>{node()}</Tabs.Root>),
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div with the ref and class', () => {
    let ref: HTMLElement | undefined;
    render(() => (
      <Tabs.Root>
        <Tabs.Panel value="1" keepMounted ref={(el) => (ref = el)} class="panel" />
      </Tabs.Root>
    ));
    const panel = screen.getByRole('tabpanel', { hidden: true });
    expect(panel.tagName).toBe('DIV');
    expect(panel).toHaveClass('panel');
    expect(ref).toBe(panel);
  });

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <Tabs.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">
              {String(typeof error === 'function' ? error() : error)}
            </span>
          )}
        >
          <Tabs.Panel value="1" keepMounted />
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'TabsRootContext is missing. Tabs parts must be placed within <Tabs.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('panels sharing a value', () => {
    it('keeps the surviving registration when a shadowed panel unmounts', async () => {
      const user = userEvent.setup();
      function App() {
        const [shadowedMounted, setShadowedMounted] = createSignal(true);

        return (
          <>
            <button type="button" onClick={() => setShadowedMounted(false)}>
              unmount shadowed
            </button>
            <Tabs.Root value="a">
              <Tabs.List>
                <Tabs.Tab value="a">A</Tabs.Tab>
                <Tabs.Tab value="b">B</Tabs.Tab>
              </Tabs.List>
              <Show when={shadowedMounted()}>
                <Tabs.Panel value="b" keepMounted data-testid="shadowed" />
              </Show>
              <Tabs.Panel value="b" keepMounted data-testid="owner" />
            </Tabs.Root>
          </>
        );
      }

      render(() => <App />);

      const tabB = screen.getAllByRole('tab')[1];
      const owner = screen.getByTestId('owner');

      // The last panel to register owns the value.
      expect(tabB).toHaveAttribute('aria-controls', owner.id);

      await user.click(screen.getByRole('button', { name: 'unmount shadowed' }));
      flush();

      expect(screen.queryByTestId('shadowed')).toBe(null);
      expect(tabB).toHaveAttribute('aria-controls', owner.id);
    });
  });

  it('sets the panel index data attribute', () => {
    render(() => (
      <Tabs.Root defaultValue="one">
        <Tabs.List>
          <Tabs.Tab value="one" />
        </Tabs.List>
        <Tabs.Panel value="one" data-testid="panel" />
      </Tabs.Root>
    ));

    expect(screen.getByTestId('panel')).toHaveAttribute('data-index', '0');
  });

  it('indexes keepMounted panels in DOM order', () => {
    render(() => (
      <Tabs.Root defaultValue="one">
        <Tabs.Panel value="one" keepMounted data-testid="panel-one" />
        <Tabs.Panel value="two" keepMounted data-testid="panel-two" />
      </Tabs.Root>
    ));

    expect(screen.getByTestId('panel-one')).toHaveAttribute('data-index', '0');
    expect(screen.getByTestId('panel-two')).toHaveAttribute('data-index', '1');
  });

  describe('prop: keepMounted', () => {
    it('keeps a hidden panel in the DOM', () => {
      const [value, setValue] = createSignal('one');
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.Panel value="one" keepMounted data-testid="panel-one" />
          <Tabs.Panel value="two" keepMounted data-testid="panel-two" />
        </Tabs.Root>
      ));

      const one = screen.getByTestId('panel-one');
      const two = screen.getByTestId('panel-two');
      expect(one).not.toHaveAttribute('hidden');
      expect(one).toHaveAttribute('tabindex', '0');
      expect(two).toHaveAttribute('hidden');
      expect(two).toHaveAttribute('data-hidden');
      expect(two).toHaveAttribute('tabindex', '-1');
      expect(two).toHaveAttribute('inert');

      setValue('two');
      flush();

      expect(screen.getByTestId('panel-one')).toBe(one);
      expect(one).toHaveAttribute('hidden');
      expect(two).not.toHaveAttribute('hidden');
      expect(two).not.toHaveAttribute('inert');
    });

    it('unmounts a hidden panel by default', async () => {
      const [value, setValue] = createSignal('one');
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.Panel value="one" data-testid="panel-one" />
          <Tabs.Panel value="two" data-testid="panel-two" />
        </Tabs.Root>
      ));

      expect(screen.queryByTestId('panel-two')).toBe(null);

      setValue('two');
      flush();

      expect(screen.getByTestId('panel-two')).toBeVisible();
      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('panel-one')).toBe(null);
      });
    });
  });

  describe('animations', () => {
    it('sets data-starting-style when mounting, then clears it', async () => {
      render(() => (
        <Tabs.Root defaultValue="one">
          <Tabs.List>
            <Tabs.Tab value="one">One</Tabs.Tab>
            <Tabs.Tab value="two">Two</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="one">Panel one</Tabs.Panel>
          <Tabs.Panel data-testid="panel-two" value="two">
            Panel two
          </Tabs.Panel>
        </Tabs.Root>
      ));

      expect(screen.queryByTestId('panel-two')).toBeNull();

      fireEvent.click(screen.getByRole('tab', { name: 'Two' }));

      expect(screen.getByTestId('panel-two')).toHaveAttribute('data-starting-style');

      await waitFor(() => {
        flush();
        expect(screen.getByTestId('panel-two')).not.toHaveAttribute('data-starting-style');
      });
    });
  });
});
