// Port of packages/react/src/tabs/tab/TabsTab.test.tsx
// Dropped: 'renders a react-router Link' and
// 'settles when the rendered component recreates its merged ref' (React components / React ref
// identity); the render-element id cases (`render={<button id />}`: React element render props,
// whose props Solid cannot read). `render={<a />}` uses the tag form; `setProps` becomes signals.
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Errored } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen } from 'test-utils';
import { Tabs } from '..';
import { describeConformance } from '../../../test/describeConformance';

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

  it('renders a button with the ref and class', () => {
    let ref: HTMLElement | undefined;
    render(() => (
      <Tabs.Root>
        <Tabs.List>
          <Tabs.Tab value="1" ref={(el) => (ref = el)} class="tab" />
        </Tabs.List>
      </Tabs.Root>
    ));
    const tab = screen.getByRole('tab');
    expect(tab.tagName).toBe('BUTTON');
    expect(tab).toHaveAttribute('type', 'button');
    expect(tab).toHaveClass('tab');
    expect(ref).toBe(tab);
  });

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

  // Upstream runs this in the browser only; JSDOM gets a mocked layout. The state is read through
  // the render function's live state object (it runs once in Solid).
  describe('state', () => {
    it('exposes tab activation direction through the render prop', () => {
      const spy = vi
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockImplementation(function getBoundingClientRect(this: HTMLElement) {
          const left = this.textContent === 'Tab 1' ? 50 : 0;
          return DOMRect.fromRect({ x: left, y: 0, width: 50, height: 20 });
        });
      const states: Tabs.Tab.State[] = [];
      const [value, setValue] = createSignal(0);

      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List>
            <Tabs.Tab
              value={0}
              render={(props, state) => {
                states[0] = state;
                return <button {...props} />;
              }}
            >
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab
              value={1}
              render={(props, state) => {
                states[1] = state;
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

      expect(states[1].active).toBe(true);
      expect(states[1].tabActivationDirection).toBe('right');
      spy.mockRestore();
    });
  });

  describe('prop: id', () => {
    it('labels the panel with the id of the tab', () => {
      render(() => (
        <Tabs.Root defaultValue="one">
          <Tabs.List>
            <Tabs.Tab value="one" id="custom">
              Tab
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="one">Panel</Tabs.Panel>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tab')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });
});
