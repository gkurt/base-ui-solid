// Port of packages/react/src/tabs/root/TabsRoot.test.tsx
// 'cleans and replaces panel registrations in Strict Mode' runs without StrictMode (React-only);
// the defaultValue-change `toErrorDev` assertion is checked with a console spy instead.
// `setProps` becomes signals; `act` becomes `flush`. Composite keyboard navigation focuses in a
// microtask, so tests await `flushMicrotasks()`. Upstream's panel `render` spies become the
// panels' `data-activation-direction` attribute (a Solid render function runs once).
import { expect, vi, describe, beforeEach, it } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor, within } from 'test-utils';
import { DirectionProvider } from '../../direction-provider';
import type { TextDirection } from '../../internals/direction-context/DirectionContext';
import { Popover } from '../../popover';
import { Dialog } from '../../dialog';
import { Tabs } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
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

describe('<Tabs.Root />', () => {
  beforeEach(function beforeHook({ skip }) {
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

    // The test fails on Safari with just:
    //
    // container.scrollLeft = 200;
    // expect(container.scrollLeft).toBe(200); 💥
    if (isSafari) {
      skip();
    }
  });

  describeConformance((props) => <Tabs.Root value={0} {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  describe('prop: children', () => {
    it('should accept a null child', () => {
      render(() => (
        <Tabs.Root value={0}>
          {null}
          <Tabs.List>
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.getAllByRole('tab')).toHaveLength(1);
    });

    it('should support empty children', () => {
      const { container } = render(() => <Tabs.Root value={1} />);

      expect(container.firstElementChild).toBeEmptyDOMElement();
    });

    it('puts the selected child in tab order', () => {
      const [value, setValue] = createSignal(1);
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([-1, 0]);

      setValue(0);
      flush();

      expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1]);
    });

    it('sets the aria-labelledby attribute on tab panels to the corresponding tab id', () => {
      render(() => (
        <Tabs.Root defaultValue="tab-0">
          <Tabs.List>
            <Tabs.Tab value="tab-0" />
            <Tabs.Tab value="tab-1" id="explicit-tab-id-1" />
            <Tabs.Tab value="tab-2" />
            <Tabs.Tab value="tab-3" id="explicit-tab-id-3" />
          </Tabs.List>
          <Tabs.Panel value="tab-1" keepMounted />
          <Tabs.Panel value="tab-0" keepMounted />
          <Tabs.Panel value="tab-2" keepMounted />
          <Tabs.Panel value="tab-3" keepMounted />
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      const tabPanels = screen.getAllByRole('tabpanel', { hidden: true });

      expect(tabPanels[0]).toHaveAttribute('aria-labelledby', tabs[1].id);
      expect(tabPanels[1]).toHaveAttribute('aria-labelledby', tabs[0].id);
      expect(tabPanels[2]).toHaveAttribute('aria-labelledby', tabs[2].id);
      expect(tabPanels[3]).toHaveAttribute('aria-labelledby', tabs[3].id);
    });

    it('sets the aria-controls attribute on tabs to the corresponding tab panel id', () => {
      render(() => (
        <Tabs.Root defaultValue="tab-0">
          <Tabs.List>
            <Tabs.Tab value="tab-0" />
            <Tabs.Tab value="tab-1" id="explicit-tab-id-1" />
            <Tabs.Tab value="tab-2" />
            <Tabs.Tab value="tab-3" id="explicit-tab-id-3" />
          </Tabs.List>
          <Tabs.Panel value="tab-1" keepMounted />
          <Tabs.Panel value="tab-0" keepMounted />
          <Tabs.Panel value="tab-2" keepMounted />
          <Tabs.Panel value="tab-3" keepMounted />
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      const tabPanels = screen.getAllByRole('tabpanel', { hidden: true });

      expect(tabs[0]).toHaveAttribute('aria-controls', tabPanels[1].id);
      expect(tabs[1]).toHaveAttribute('aria-controls', tabPanels[0].id);
      expect(tabs[2]).toHaveAttribute('aria-controls', tabPanels[2].id);
      expect(tabs[3]).toHaveAttribute('aria-controls', tabPanels[3].id);
    });

    it('sets aria-controls on the first tab when no value is provided', () => {
      render(() => (
        <Tabs.Root>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted />
          <Tabs.Panel value={1} keepMounted />
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      const tabPanels = screen.getAllByRole('tabpanel', { hidden: true });

      expect(tabs[0]).toHaveAttribute('aria-controls', tabPanels[0].id);
      expect(tabs[1]).toHaveAttribute('aria-controls', tabPanels[1].id);
      expect(tabPanels[0]).toHaveAttribute('aria-labelledby', tabs[0].id);
      expect(tabPanels[1]).toHaveAttribute('aria-labelledby', tabs[1].id);
    });

    it('syncs aria-controls to the mounted tab panel when keepMounted is false', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root defaultValue="tab-0">
          <Tabs.List>
            <Tabs.Tab value="tab-0">Tab 0</Tabs.Tab>
            <Tabs.Tab value="tab-1">Tab 1</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="tab-0">Panel 0</Tabs.Panel>
          <Tabs.Panel value="tab-1">Panel 1</Tabs.Panel>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      const [firstTabPanel] = screen.getAllByRole('tabpanel');

      expect(tabs[0]).toHaveAttribute('aria-controls', firstTabPanel.id);
      expect(tabs[1]).not.toHaveAttribute('aria-controls');

      await user.click(tabs[1]);

      await waitFor(() => {
        flush();
        expect(tabs[1]).toHaveAttribute('aria-controls', screen.getByText('Panel 1').id);
      });

      const [secondTabPanel] = screen.getAllByRole('tabpanel');
      expect(secondTabPanel).toHaveTextContent('Panel 1');
      expect(tabs[0]).not.toHaveAttribute('aria-controls');
    });

    // Solid: there is no StrictMode double-invocation; the replace/unmount/remount flow still runs.
    it('cleans and replaces panel registrations in Strict Mode', async () => {
      const { user } = setup();
      function App() {
        const [panel, setPanel] = createSignal({ id: 'panel-a', mounted: true, value: 'a' });

        return (
          <>
            <button
              type="button"
              onClick={() => setPanel({ id: 'panel-b', mounted: true, value: 'b' })}
            >
              replace
            </button>
            <button
              type="button"
              onClick={() => setPanel((current) => ({ ...current, mounted: false }))}
            >
              unmount
            </button>
            <button
              type="button"
              onClick={() => setPanel({ id: 'panel-c', mounted: true, value: 'b' })}
            >
              remount
            </button>
            <Tabs.Root value="a">
              <Tabs.List>
                <Tabs.Tab value="a">A</Tabs.Tab>
                <Tabs.Tab value="b">B</Tabs.Tab>
              </Tabs.List>
              <Show when={panel().mounted ? panel() : undefined} keyed>
                {(p) => <Tabs.Panel value={p.value} keepMounted />}
              </Show>
            </Tabs.Root>
          </>
        );
      }

      render(() => <App />);
      const [tabA, tabB] = screen.getAllByRole('tab');

      expect(tabA).toHaveAttribute(
        'aria-controls',
        screen.getByRole('tabpanel', { hidden: true }).id,
      );
      expect(tabB).not.toHaveAttribute('aria-controls');

      await user.click(screen.getByRole('button', { name: 'replace' }));
      expect(tabA).not.toHaveAttribute('aria-controls');
      expect(tabB).toHaveAttribute(
        'aria-controls',
        screen.getByRole('tabpanel', { hidden: true }).id,
      );

      await user.click(screen.getByRole('button', { name: 'unmount' }));
      expect(tabA).not.toHaveAttribute('aria-controls');
      expect(tabB).not.toHaveAttribute('aria-controls');

      await user.click(screen.getByRole('button', { name: 'remount' }));
      expect(tabA).not.toHaveAttribute('aria-controls');
      expect(tabB).toHaveAttribute(
        'aria-controls',
        screen.getByRole('tabpanel', { hidden: true }).id,
      );
    });
  });

  describe('prop: value', () => {
    it('should pass selected prop to children', () => {
      render(() => (
        <Tabs.Root value={1}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));
      const tabElements = screen.getAllByRole('tab');
      expect(tabElements[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabElements[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('should support values of different types', () => {
      const tabValues = [0, '1', { value: 2 }, () => 3, Symbol('4'), /5/];

      render(() => (
        <Tabs.Root>
          <Tabs.List>
            <For each={tabValues}>{(value) => <Tabs.Tab value={value} />}</For>
          </Tabs.List>
          <For each={tabValues}>{(value) => <Tabs.Panel value={value} keepMounted />}</For>
        </Tabs.Root>
      ));

      const tabElements = screen.getAllByRole('tab');
      const tabPanelElements = screen.getAllByRole('tabpanel', { hidden: true });

      for (let index = 0; index < tabValues.length; index += 1) {
        expect(tabPanelElements[index]).toHaveAttribute('aria-labelledby', tabElements[index].id);

        tabElements[index].click();
        flush();

        expect(tabElements[index]).toHaveAttribute('aria-selected', 'true');
        expect(tabPanelElements[index]).not.toHaveAttribute('hidden');
      }
    });

    it('should support a function as the default value', () => {
      const functionValue = () => 1;

      render(() => (
        <Tabs.Root defaultValue={functionValue}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={functionValue} />
          </Tabs.List>
        </Tabs.Root>
      ));

      const tabElements = screen.getAllByRole('tab');
      expect(tabElements[1]).toHaveAttribute('aria-selected', 'true');
    });
  });

  describe('disabled tabs', () => {
    it('should select the second tab when the first one is disabled', () => {
      render(() => (
        <Tabs.Root>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Disabled tab
            </Tabs.Tab>
            <Tabs.Tab value={1}>Enabled tab</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted>
            Disabled panel
          </Tabs.Panel>
          <Tabs.Panel value={1} keepMounted>
            Enabled panel
          </Tabs.Panel>
        </Tabs.Root>
      ));

      const [disabledTab, enabledTab] = screen.getAllByRole('tab');
      const [disabledPanel, enabledPanel] = screen.getAllByRole('tabpanel', { hidden: true });

      expect(disabledTab).toHaveAttribute('aria-selected', 'false');
      expect(enabledTab).toHaveAttribute('aria-selected', 'true');
      expect(disabledPanel).toHaveAttribute('hidden');
      expect(enabledPanel).not.toHaveAttribute('hidden');
      expect(enabledPanel).toHaveTextContent('Enabled panel');
    });

    it('should select the third tab when first two tabs are disabled', () => {
      render(() => (
        <Tabs.Root>
          <Tabs.List>
            <Tabs.Tab value={0} disabled data-testid="tab-0">
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1} disabled data-testid="tab-1">
              Tab 1
            </Tabs.Tab>
            <Tabs.Tab value={2} data-testid="tab-2">
              Tab 2
            </Tabs.Tab>
            <Tabs.Tab value={3} data-testid="tab-3">
              Tab 3
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0}>Panel 0</Tabs.Panel>
          <Tabs.Panel value={1}>Panel 1</Tabs.Panel>
          <Tabs.Panel value={2}>Panel 2</Tabs.Panel>
          <Tabs.Panel value={3}>Panel 3</Tabs.Panel>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');

      // The first non-disabled tab (tab 2) should be selected
      expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[3]).toHaveAttribute('aria-selected', 'false');
    });

    it('should still honor explicit defaultValue even if it points to a disabled tab', () => {
      render(() => (
        <Tabs.Root defaultValue={0}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled data-testid="tab-0">
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1} data-testid="tab-1">
              Tab 1
            </Tabs.Tab>
            <Tabs.Tab value={2} data-testid="tab-2">
              Tab 2
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0}>Panel 0</Tabs.Panel>
          <Tabs.Panel value={1}>Panel 1</Tabs.Panel>
          <Tabs.Panel value={2}>Panel 2</Tabs.Panel>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');

      // The explicitly set disabled tab should be selected
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[2]).toHaveAttribute('aria-selected', 'false');
    });

    it('continues honoring an initially disabled explicit defaultValue after defaultValue changes', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const [defaultValue, setDefaultValue] = createSignal(0);
      render(() => (
        <Tabs.Root defaultValue={defaultValue()}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

      setDefaultValue(1);
      flush();
      errorSpy.mockRestore();

      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[2]).toHaveAttribute('aria-selected', 'false');
    });

    it('should still honor explicit value prop even if it points to a disabled tab', () => {
      render(() => (
        <Tabs.Root value={0}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled data-testid="tab-0">
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1} data-testid="tab-1">
              Tab 1
            </Tabs.Tab>
            <Tabs.Tab value={2} data-testid="tab-2">
              Tab 2
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0}>Panel 0</Tabs.Panel>
          <Tabs.Panel value={1}>Panel 1</Tabs.Panel>
          <Tabs.Panel value={2}>Panel 2</Tabs.Panel>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');

      // The explicitly set disabled tab should be selected
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[2]).toHaveAttribute('aria-selected', 'false');
    });

    it('does not set tabIndex=0 on disabled tabs when they are programmatically selected', async () => {
      const [value, setValue] = createSignal(1);
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0}>Panel 0</Tabs.Panel>
          <Tabs.Panel value={1}>Panel 1</Tabs.Panel>
          <Tabs.Panel value={2}>Panel 2</Tabs.Panel>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');

      // Initially, tab 1 is selected and should be highlighted (tabIndex=0)
      expect(tabs[1]).toHaveAttribute('tabindex', '0');
      expect(tabs[0]).toHaveAttribute('tabindex', '-1');
      expect(tabs[2]).toHaveAttribute('tabindex', '-1');

      // Programmatically select the disabled tab 0
      setValue(0);
      flush();
      await flushMicrotasks();

      // The disabled tab should be selected but NOT highlighted (tabIndex should remain -1)
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[0]).toHaveAttribute('tabindex', '-1');

      // The previously highlighted tab should retain the highlight
      expect(tabs[1]).toHaveAttribute('tabindex', '0');
    });

    it('does not select any tab when all tabs are disabled', () => {
      render(() => (
        <Tabs.Root>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1} disabled>
              Tab 1
            </Tabs.Tab>
            <Tabs.Tab value={2} disabled>
              Tab 2
            </Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted>
            Panel 0
          </Tabs.Panel>
          <Tabs.Panel value={1} keepMounted>
            Panel 1
          </Tabs.Panel>
          <Tabs.Panel value={2} keepMounted>
            Panel 2
          </Tabs.Panel>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      const panels = screen.getAllByRole('tabpanel', { hidden: true });

      // No tab should be selected
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[2]).toHaveAttribute('aria-selected', 'false');

      // All panels should be hidden
      expect(panels[0]).toHaveAttribute('hidden');
      expect(panels[1]).toHaveAttribute('hidden');
      expect(panels[2]).toHaveAttribute('hidden');
    });
  });

  describe('prop: onValueChange', () => {
    it('when `activateOnFocus = true` should call onValueChange on pointerdown', async () => {
      const { user } = setup();
      const handleChange = vi.fn();
      const handlePointerDown = vi.fn();
      render(() => (
        <Tabs.Root value={0} onValueChange={handleChange}>
          <Tabs.List activateOnFocus>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} onPointerDown={handlePointerDown} />
          </Tabs.List>
        </Tabs.Root>
      ));

      await user.pointer({ keys: '[MouseLeft>]', target: screen.getAllByRole('tab')[1] });
      expect(handleChange.mock.calls.length).toBe(1);
      expect(handlePointerDown.mock.calls.length).toBe(1);
    });

    it.skipIf(isJSDOM)('should call onValueChange when clicking', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root value={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      fireEvent.click(screen.getAllByRole('tab')[1]);
      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(1);
      expect(handleChange.mock.calls[0][1].activationDirection).toBe('right');
    });

    it('should not call onValueChange on non-main button clicks', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root value={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      // Solid: React drops `click` events of the secondary button; browsers dispatch `auxclick`
      // for non-main buttons instead, which the tab ignores.
      fireEvent(screen.getAllByRole('tab')[1], new MouseEvent('auxclick', { button: 2, bubbles: true }));
      expect(handleChange.mock.calls.length).toBe(0);
    });

    it('should not call onValueChange when already active', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root value={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      fireEvent.click(screen.getAllByRole('tab')[0]);
      expect(handleChange.mock.calls.length).toBe(0);
    });

    it('when `activateOnFocus = true` should call onValueChange if an unactive tab gets focused', async () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root value={0} onValueChange={handleChange}>
          <Tabs.List activateOnFocus>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      const [firstTab] = screen.getAllByRole('tab');

      focus(firstTab);

      fireEvent.keyDown(firstTab, { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(1);
    });

    it('when `activateOnFocus = false` should not call onValueChange if an unactive tab gets focused', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root value={1} onValueChange={handleChange}>
          <Tabs.List activateOnFocus={false}>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      const [firstTab] = screen.getAllByRole('tab');

      focus(firstTab);

      expect(handleChange.mock.calls.length).toBe(0);
    });

    it('calls onValueChange when auto-selecting the first tab on mount', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(0);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');
      expect(handleChange.mock.calls[0][1].activationDirection).toBe('none');

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    });

    it('calls onValueChange with the selected value when the implicit default matches a later tab', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(0);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('calls onValueChange when the implicit first tab is disabled', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(1);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');
      expect(handleChange.mock.calls[0][1].activationDirection).toBe('none');

      const tabs = screen.getAllByRole('tab');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('does not cancel automatic value changes', () => {
      const handleChange = vi.fn(
        (_value: Tabs.Tab.Value, eventDetails: Tabs.Root.ChangeEventDetails) => {
          eventDetails.cancel();
        },
      );

      render(() => (
        <Tabs.Root onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(1);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');
      expect(handleChange.mock.calls[0][1].event).toBeInstanceOf(Event);
      expect(handleChange.mock.calls[0][1].event.type).toBe('base-ui');
      expect(handleChange.mock.calls[0][1].trigger).toBe(undefined);
      expect(handleChange.mock.calls[0][1].activationDirection).toBe('none');

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('does not move an uncontrolled selection when a user-initiated change is canceled', async () => {
      const { user } = setup();
      const handleChange = vi.fn(
        (_value: Tabs.Tab.Value, eventDetails: Tabs.Root.ChangeEventDetails) => {
          if (eventDetails.reason === 'none') {
            eventDetails.cancel();
          }
        },
      );

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

      await user.click(tabs[1]);

      expect(handleChange).toHaveBeenCalledTimes(1);
      expect(handleChange.mock.calls[0][1].reason).toBe('none');
      // The canceled click must not commit the new value in an uncontrolled root.
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    });

    it('calls onValueChange with null when all tabs are initially disabled', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1} disabled>
              Tab 1
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(null);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');
      expect(handleChange.mock.calls[0][1].activationDirection).toBe('none');

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    });

    it('does not emit missing when an enabled tab appears after all tabs were disabled', () => {
      const handleChange = vi.fn();
      const [enableSecond, setEnableSecond] = createSignal(false);

      render(() => (
        <Tabs.Root onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1} disabled={!enableSecond()}>
              Tab 1
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(null);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');

      setEnableSecond(true);
      flush();

      expect(handleChange.mock.calls.length).toBe(1);
      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    });

    it('does not call onValueChange on initial render when defaultValue is provided', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root defaultValue={1} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(0);

      const tabs = screen.getAllByRole('tab');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('does not call onValueChange on initial render when defaultValue is null', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root defaultValue={null} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(0);

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    });

    it('treats defaultValue={undefined} as an implicit default when the first tab is disabled', () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root defaultValue={undefined} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(1);
      expect(handleChange.mock.calls[0][0]).toBe(1);
      expect(handleChange.mock.calls[0][1].reason).toBe('initial');
      expect(handleChange.mock.calls[0][1].activationDirection).toBe('none');

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('calls onValueChange when the selected tab becomes disabled', async () => {
      const handleChange = vi.fn();
      const [disableFirst, setDisableFirst] = createSignal(false);

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled={disableFirst()}>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      setDisableFirst(true);
      flush();

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledExactlyOnceWith(
          1,
          expect.objectContaining({ reason: 'disabled', activationDirection: 'none' }),
        );
      });

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('calls onValueChange when an explicit disabled default becomes disabled again', async () => {
      const handleChange = vi.fn();
      const [disableFirst, setDisableFirst] = createSignal(true);

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled={disableFirst()}>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleChange.mock.calls.length).toBe(0);
      expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');

      setDisableFirst(false);
      flush();

      expect(handleChange.mock.calls.length).toBe(0);
      expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');

      setDisableFirst(true);
      flush();

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledExactlyOnceWith(
          1,
          expect.objectContaining({ reason: 'disabled' }),
        );
      });
      expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true');
    });

    it('calls onValueChange when the selected tab becomes disabled with keepMounted panels', async () => {
      const handleChange = vi.fn();
      const [disableFirst, setDisableFirst] = createSignal(false);

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled={disableFirst()}>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted>
            Panel 0
          </Tabs.Panel>
          <Tabs.Panel value={1} keepMounted>
            Panel 1
          </Tabs.Panel>
        </Tabs.Root>
      ));

      setDisableFirst(true);
      flush();

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledExactlyOnceWith(
          1,
          expect.objectContaining({ reason: 'disabled' }),
        );
      });

      const panels = screen.getAllByRole('tabpanel', { hidden: true });
      expect(panels[0]).toHaveAttribute('hidden');
      expect(panels[1]).not.toHaveAttribute('hidden');
    });

    it('calls onValueChange when the selected tab is removed', async () => {
      const handleChange = vi.fn();
      const [showFirstTab, setShowFirstTab] = createSignal(true);

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Show when={showFirstTab()}>
              <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            </Show>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      setShowFirstTab(false);
      flush();

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledExactlyOnceWith(
          1,
          expect.objectContaining({ reason: 'missing' }),
        );
      });

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[0]).toHaveTextContent('Tab 1');
      expect(tabs[0]).toHaveAttribute('tabindex', '0');
    });

    it('calls onValueChange with null when the selected tab is removed and no tabs remain', async () => {
      const handleChange = vi.fn();
      const [showTab, setShowTab] = createSignal(true);

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Show when={showTab()}>
              <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
            </Show>
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted>
            Panel 0
          </Tabs.Panel>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tabpanel')).not.toHaveAttribute('hidden');

      setShowTab(false);
      flush();

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledExactlyOnceWith(
          null,
          expect.objectContaining({ reason: 'missing' }),
        );
      });

      expect(screen.queryAllByRole('tab').length).toBe(0);
      expect(screen.getByRole('tabpanel', { hidden: true })).toHaveAttribute('hidden');
    });

    it('calls onValueChange with null when a populated tab list is replaced by an empty one', async () => {
      const handleChange = vi.fn();
      const [empty, setEmpty] = createSignal(false);

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Show when={empty() ? 'empty' : 'populated'} keyed>
            {(key) => (
              <Tabs.List>
                <Show when={key === 'populated'}>
                  <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
                </Show>
              </Tabs.List>
            )}
          </Show>
          <Tabs.Panel value={0} keepMounted>
            Panel 0
          </Tabs.Panel>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tabpanel')).not.toHaveAttribute('hidden');

      setEmpty(true);
      flush();

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledWith(
          null,
          expect.objectContaining({ reason: 'missing' }),
        );
      });

      const panel = screen.getByRole('tabpanel', { hidden: true });
      expect(panel).toHaveAttribute('hidden');
      expect(panel).not.toHaveAttribute('aria-labelledby');
    });

    it('calls onValueChange when an explicit defaultValue points at a tab that is never present', async () => {
      const handleChange = vi.fn();

      render(() => (
        <Tabs.Root defaultValue={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      await waitFor(() => {
        expect(handleChange).toHaveBeenCalledExactlyOnceWith(
          1,
          expect.objectContaining({ reason: 'missing' }),
        );
      });

      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    });

    it('does not emit a second change when the fallback resolves to the current value', () => {
      const handleValueChange = vi.fn();

      // Tabs can transiently share a value while a dynamic list is reordered.
      // Duplicate values are not a supported configuration and this test makes
      // no claim about the resulting DOM state; it only pins that the automatic
      // fallback settles instead of re-emitting.
      //
      // The implicit default (`0`) matches no tab, so the root falls back to the
      // first enabled tab. The disabled tab shares that value, so the selection
      // still looks disabled on the next pass and must not be re-committed.
      render(() => (
        <Tabs.Root onValueChange={handleValueChange}>
          <Tabs.List>
            <Tabs.Tab value="a" disabled>
              Stale duplicate
            </Tabs.Tab>
            <Tabs.Tab value="a">A</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(handleValueChange).toHaveBeenCalledTimes(1);
      expect(handleValueChange.mock.calls[0][0]).toBe('a');
      expect(handleValueChange.mock.calls[0][1].reason).toBe('initial');
    });

    it('does not call onValueChange when a controlled selected tab becomes disabled', () => {
      const handleChange = vi.fn();
      const [disableFirst, setDisableFirst] = createSignal(false);

      render(() => (
        <Tabs.Root value={0} onValueChange={handleChange}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled={disableFirst()}>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      setDisableFirst(true);
      flush();

      expect(handleChange.mock.calls.length).toBe(0);
      const tabs = screen.getAllByRole('tab');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    });

    it('keeps a roving focus entry point when a controlled selected tab is removed', async () => {
      const handleChange = vi.fn();
      const [showLastTab, setShowLastTab] = createSignal(true);
      const user = userEvent.setup();

      render(() => (
        <>
          <button type="button">Before</button>
          <Tabs.Root value={2} onValueChange={handleChange}>
            <Tabs.List>
              <Tabs.Tab value={0}>Tab 0</Tabs.Tab>
              <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
              <Show when={showLastTab()}>
                <Tabs.Tab value={2}>Tab 2</Tabs.Tab>
              </Show>
            </Tabs.List>
          </Tabs.Root>
        </>
      ));

      setShowLastTab(false);
      flush();

      expect(handleChange).not.toHaveBeenCalled();
      const [firstTab, secondTab] = screen.getAllByRole('tab');
      expect(firstTab).toHaveAttribute('aria-selected', 'false');
      expect(secondTab).toHaveAttribute('aria-selected', 'false');
      expect([firstTab.tabIndex, secondTab.tabIndex]).toEqual([0, -1]);

      focus(screen.getByRole('button', { name: 'Before' }));
      await user.tab();
      flush();

      expect(firstTab).toHaveFocus();

      await user.keyboard('{ArrowRight}');
      await flushMicrotasks();

      expect(secondTab).toHaveFocus();
      expect(handleChange).not.toHaveBeenCalled();
    });
  });

  describe('prop: orientation', () => {
    it('does not add aria-orientation by default', () => {
      render(() => (
        <Tabs.Root value={0}>
          <Tabs.List>
            <Tabs.Root />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tablist')).not.toHaveAttribute('aria-orientation');
    });

    it('adds the proper aria-orientation when vertical', () => {
      render(() => (
        <Tabs.Root value={0} orientation="vertical">
          <Tabs.List>
            <Tabs.Root />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
    });
  });

  describe('pointer navigation', () => {
    it('selects the clicked tab', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root defaultValue={0}>
          <Tabs.List activateOnFocus={false}>
            <Tabs.Tab value={0}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={1}>Tab 2</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 3</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted>
            Panel 1
          </Tabs.Panel>
          <Tabs.Panel value={1} keepMounted>
            Panel 2
          </Tabs.Panel>
          <Tabs.Panel value={2} keepMounted>
            Panel 3
          </Tabs.Panel>
        </Tabs.Root>
      ));

      const tab2 = screen.getByRole('tab', { name: 'Tab 2' });
      await user.click(tab2);

      const panels = screen.getAllByRole('tabpanel', { hidden: true });

      expect(panels[0]).toHaveAttribute('hidden');
      expect(panels[1]).not.toHaveAttribute('hidden');
      expect(panels[2]).toHaveAttribute('hidden');
    });

    it('does not select the clicked disabled tab', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root defaultValue={0}>
          <Tabs.List activateOnFocus={false}>
            <Tabs.Tab value={0}>Tab 1</Tabs.Tab>
            <Tabs.Tab disabled value={1}>
              Tab 2
            </Tabs.Tab>
            <Tabs.Tab value={2}>Tab 3</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0} keepMounted>
            Panel 1
          </Tabs.Panel>
          <Tabs.Panel value={1} keepMounted>
            Panel 2
          </Tabs.Panel>
          <Tabs.Panel value={2} keepMounted>
            Panel 3
          </Tabs.Panel>
        </Tabs.Root>
      ));

      const tab2 = screen.getByRole('tab', { name: 'Tab 2' });
      await user.click(tab2);

      const panels = screen.getAllByRole('tabpanel', { hidden: true });

      expect(panels[0]).not.toHaveAttribute('hidden');
      expect(panels[1]).toHaveAttribute('hidden');
      expect(panels[2]).toHaveAttribute('hidden');
    });
  });

  describe('keyboard navigation when focus is on a tab', () => {
    const keyboardNavigationCases = [
      {
        name: 'horizontal ltr',
        orientation: 'horizontal',
        direction: 'ltr',
        previousItemKey: 'ArrowLeft',
        nextItemKey: 'ArrowRight',
      },
      {
        name: 'horizontal rtl',
        orientation: 'horizontal',
        direction: 'rtl',
        previousItemKey: 'ArrowRight',
        nextItemKey: 'ArrowLeft',
      },
      {
        name: 'vertical',
        orientation: 'vertical',
        direction: undefined,
        previousItemKey: 'ArrowUp',
        nextItemKey: 'ArrowDown',
      },
    ] as const;

    // Solid: the upstream cases are repeated per key/activation mode; they render through this
    // helper. Upstream runs the RTL case only in the browser; it passes in JSDOM here.
    function renderTabs(options: {
      orientation?: Tabs.Root.Props['orientation'];
      direction?: TextDirection;
      value: number;
      activateOnFocus?: boolean;
      disabled?: number[];
    }) {
      const handleChange = vi.fn();
      const handleKeyDown = vi.fn();
      render(() => (
        <DirectionProvider direction={options.direction}>
          <Tabs.Root
            onValueChange={handleChange}
            orientation={options.orientation}
            value={options.value}
          >
            <Tabs.List activateOnFocus={options.activateOnFocus} onKeyDown={handleKeyDown}>
              <Tabs.Tab value={0} disabled={options.disabled?.includes(0)} />
              <Tabs.Tab value={1} disabled={options.disabled?.includes(1)} />
              <Tabs.Tab value={2} disabled={options.disabled?.includes(2)} />
            </Tabs.List>
          </Tabs.Root>
        </DirectionProvider>
      ));
      return { handleChange, handleKeyDown, tabs: screen.getAllByRole('tab') };
    }

    describe.each(keyboardNavigationCases)(
      'when focus is on a tab element in a $name tablist',
      ({ orientation, direction, previousItemKey, nextItemKey }) => {
        describe(`${previousItemKey}`, () => {
          describe('with `activateOnFocus = false`', () => {
            it('moves focus to the last tab without activating it if focus is on the first tab', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 0,
                activateOnFocus: false,
              });
              const [firstTab, , lastTab] = tabs;
              focus(firstTab);

              fireEvent.keyDown(firstTab, { key: previousItemKey });
              await flushMicrotasks();

              expect(lastTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });

            it('moves focus to the previous tab without activating it', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 1,
                activateOnFocus: false,
              });
              const [firstTab, secondTab] = tabs;
              focus(secondTab);

              fireEvent.keyDown(secondTab, { key: previousItemKey });
              await flushMicrotasks();

              expect(firstTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });

            it('moves focus to a disabled tab without activating it', async () => {
              const { handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 2,
                activateOnFocus: false,
                disabled: [1],
              });
              const [, disabledTab, lastTab] = tabs;
              focus(lastTab);

              fireEvent.keyDown(lastTab, { key: previousItemKey });
              await flushMicrotasks();

              expect(disabledTab).toHaveFocus();
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });
          });

          describe('with `activateOnFocus = true`', () => {
            it('moves focus to the last tab while activating it if focus is on the first tab', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 0,
                activateOnFocus: true,
              });
              const [firstTab, , lastTab] = tabs;
              focus(firstTab);

              fireEvent.keyDown(firstTab, { key: previousItemKey });
              await flushMicrotasks();

              expect(lastTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(1);
              expect(handleChange.mock.calls[0][0]).toBe(2);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });

            it('moves focus to the previous tab while activating it', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 1,
                activateOnFocus: true,
              });
              const [firstTab, secondTab] = tabs;
              focus(secondTab);

              fireEvent.keyDown(secondTab, { key: previousItemKey });
              await flushMicrotasks();

              expect(firstTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(1);
              expect(handleChange.mock.calls[0][0]).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });
          });

          it('moves focus to a disabled tab without activating it', async () => {
            const { handleKeyDown, tabs } = renderTabs({
              orientation,
              direction,
              value: 2,
              disabled: [1],
            });
            const [, disabledTab, lastTab] = tabs;
            focus(lastTab);

            fireEvent.keyDown(lastTab, { key: previousItemKey });
            await flushMicrotasks();

            expect(disabledTab).toHaveFocus();
            expect(handleKeyDown.mock.calls.length).toBe(1);
            expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
          });
        });

        describe(`${nextItemKey}`, () => {
          describe('with `activateOnFocus = false`', () => {
            it('moves focus to the first tab without activating it if focus is on the last tab', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 2,
                activateOnFocus: false,
              });
              const [firstTab, , lastTab] = tabs;
              focus(lastTab);

              fireEvent.keyDown(lastTab, { key: nextItemKey });
              await flushMicrotasks();

              expect(firstTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });

            it('moves focus to the next tab without activating it', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 1,
                activateOnFocus: false,
              });
              const [, secondTab, lastTab] = tabs;
              focus(secondTab);

              fireEvent.keyDown(secondTab, { key: nextItemKey });
              await flushMicrotasks();

              expect(lastTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });

            it('moves focus to a disabled tab without activating it', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 0,
                activateOnFocus: false,
                disabled: [1],
              });
              const [firstTab, disabledTab, thirdTab] = tabs;
              focus(firstTab);

              fireEvent.keyDown(firstTab, { key: nextItemKey });
              await flushMicrotasks();

              expect(disabledTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);

              fireEvent.keyDown(disabledTab, { key: nextItemKey });
              await flushMicrotasks();
              expect(thirdTab).toHaveFocus();
            });
          });

          describe('with `activateOnFocus = true`', () => {
            it('moves focus to the first tab while activating it if focus is on the last tab', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 2,
                activateOnFocus: true,
              });
              const [firstTab, , lastTab] = tabs;
              focus(lastTab);

              fireEvent.keyDown(lastTab, { key: nextItemKey });
              await flushMicrotasks();

              expect(firstTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(1);
              expect(handleChange.mock.calls[0][0]).toBe(0);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });

            it('moves focus to the next tab while activating it', async () => {
              const { handleChange, handleKeyDown, tabs } = renderTabs({
                orientation,
                direction,
                value: 1,
                activateOnFocus: true,
              });
              const [, secondTab, lastTab] = tabs;
              focus(secondTab);

              fireEvent.keyDown(secondTab, { key: nextItemKey });
              await flushMicrotasks();

              expect(lastTab).toHaveFocus();
              expect(handleChange.mock.calls.length).toBe(1);
              expect(handleChange.mock.calls[0][0]).toBe(2);
              expect(handleKeyDown.mock.calls.length).toBe(1);
              expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
            });
          });

          it('moves focus to a disabled tab without activating it', async () => {
            const { handleKeyDown, tabs } = renderTabs({
              orientation,
              direction,
              value: 0,
              disabled: [1],
            });
            const [firstTab, disabledTab, thirdTab] = tabs;
            focus(firstTab);

            fireEvent.keyDown(firstTab, { key: nextItemKey });
            await flushMicrotasks();

            expect(disabledTab).toHaveFocus();
            expect(handleKeyDown.mock.calls.length).toBe(1);
            expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);

            fireEvent.keyDown(disabledTab, { key: nextItemKey });
            await flushMicrotasks();
            expect(thirdTab).toHaveFocus();
          });
        });

        describe('modifier keys', () => {
          it.each([
            { modifierKey: 'Shift' },
            { modifierKey: 'Control' },
            { modifierKey: 'Alt' },
            { modifierKey: 'Meta' },
          ])('does not move focus when modifier key: $modifierKey is pressed', async ({
            modifierKey,
          }) => {
            const user = userEvent.setup();
            const { handleChange, handleKeyDown, tabs } = renderTabs({
              orientation,
              direction,
              value: 0,
            });
            const [firstTab] = tabs;

            await user.keyboard('[Tab]');
            await flushMicrotasks();
            expect(firstTab).toHaveFocus();

            await user.keyboard(`{${modifierKey}>}{${nextItemKey}}`);
            await flushMicrotasks();
            expect(firstTab).toHaveFocus();
            expect(handleChange.mock.calls.length).toBe(0);
            expect(handleKeyDown.mock.calls.length).toBe(2);

            await user.keyboard(`{${modifierKey}>}{${previousItemKey}}`);
            await flushMicrotasks();
            expect(firstTab).toHaveFocus();
            expect(handleChange.mock.calls.length).toBe(0);
            expect(handleKeyDown.mock.calls.length).toBe(4);
          });
        });
      },
    );

    describe('when focus is on a tab regardless of orientation', () => {
      describe('Home', () => {
        it('when `activateOnFocus = false`, moves focus to the first tab without activating it', async () => {
          const { handleChange, handleKeyDown, tabs } = renderTabs({
            value: 2,
            activateOnFocus: false,
          });
          const [firstTab, , lastTab] = tabs;
          focus(lastTab);

          fireEvent.keyDown(lastTab, { key: 'Home' });
          await flushMicrotasks();

          expect(firstTab).toHaveFocus();
          expect(handleChange.mock.calls.length).toBe(0);
          expect(handleKeyDown.mock.calls.length).toBe(1);
          expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
        });

        it('when `activateOnFocus = true`, moves focus to the first tab while activating it', async () => {
          const { handleChange, handleKeyDown, tabs } = renderTabs({
            value: 2,
            activateOnFocus: true,
          });
          const [firstTab, , lastTab] = tabs;
          focus(lastTab);

          fireEvent.keyDown(lastTab, { key: 'Home' });
          await flushMicrotasks();

          expect(firstTab).toHaveFocus();
          expect(handleChange.mock.calls.length).toBe(1);
          expect(handleChange.mock.calls[0][0]).toBe(0);
          expect(handleKeyDown.mock.calls.length).toBe(1);
          expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
        });

        it.each([{ activateOnFocus: false }, { activateOnFocus: true }])(
          'when `activateOnFocus = $activateOnFocus`, moves focus to a disabled tab without activating it',
          async ({ activateOnFocus }) => {
            const { handleChange, handleKeyDown, tabs } = renderTabs({
              value: 2,
              activateOnFocus,
              disabled: [0],
            });
            const [disabledTab, , lastTab] = tabs;
            focus(lastTab);

            fireEvent.keyDown(lastTab, { key: 'Home' });
            await flushMicrotasks();

            expect(disabledTab).toHaveFocus();
            expect(handleChange.mock.calls.length).toBe(0);
            expect(handleKeyDown.mock.calls.length).toBe(1);
            expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
          },
        );
      });

      describe('End', () => {
        it('when `activateOnFocus = false`, moves focus to the last tab without activating it', async () => {
          const { handleChange, handleKeyDown, tabs } = renderTabs({
            value: 0,
            activateOnFocus: false,
          });
          const [firstTab, , lastTab] = tabs;
          focus(firstTab);

          fireEvent.keyDown(firstTab, { key: 'End' });
          await flushMicrotasks();

          expect(lastTab).toHaveFocus();
          expect(handleChange.mock.calls.length).toBe(0);
          expect(handleKeyDown.mock.calls.length).toBe(1);
          expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
        });

        it('when `activateOnFocus = true`, moves focus to the last tab while activating it', async () => {
          const { handleChange, handleKeyDown, tabs } = renderTabs({
            value: 0,
            activateOnFocus: true,
          });
          const [firstTab, , lastTab] = tabs;
          focus(firstTab);

          fireEvent.keyDown(firstTab, { key: 'End' });
          await flushMicrotasks();

          expect(lastTab).toHaveFocus();
          expect(handleChange.mock.calls.length).toBe(1);
          expect(handleChange.mock.calls[0][0]).toBe(2);
          expect(handleKeyDown.mock.calls.length).toBe(1);
          expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
        });

        it.each([{ activateOnFocus: false }, { activateOnFocus: true }])(
          'when `activateOnFocus = $activateOnFocus`, moves focus to a disabled tab without activating it',
          async ({ activateOnFocus }) => {
            const { handleChange, handleKeyDown, tabs } = renderTabs({
              value: 0,
              activateOnFocus,
              disabled: [2],
            });
            const [firstTab, , disabledTab] = tabs;
            focus(firstTab);

            fireEvent.keyDown(firstTab, { key: 'End' });
            await flushMicrotasks();

            expect(disabledTab).toHaveFocus();
            expect(handleChange.mock.calls.length).toBe(0);
            expect(handleKeyDown.mock.calls.length).toBe(1);
            expect(handleKeyDown.mock.calls[0][0]).toHaveProperty('defaultPrevented', true);
          },
        );
      });
    });

    it('should allow to focus first tab when there are no active tabs', () => {
      render(() => (
        <Tabs.Root defaultValue={0}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.getAllByRole('tab').map((tab) => tab.getAttribute('tabIndex'))).toEqual([
        '0',
        '-1',
      ]);
    });
  });

  // Upstream's panel `render` spies (one call per React render) become the panels'
  // `data-activation-direction` attribute: a Solid render function runs once.
  describe.skipIf(isJSDOM)('activation direction', () => {
    function waitForAnimationFrame() {
      return new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    }

    async function waitForSettledPanelTransitions() {
      await flushMicrotasks();
      // One frame lets panel transition work scheduled during the click settle,
      // and the second frame lets any resulting update land before the
      // next click assertion starts observing.
      await waitForAnimationFrame();
      await waitForAnimationFrame();
      flush();
    }

    function getPanel(value: number | string) {
      return screen.getByTestId(`panel-${value}`);
    }

    it('should set the `data-activation-direction` attribute on the tabs root with orientation=horizontal', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root data-testid="root">
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
          <Tabs.Panel value={0} data-testid="panel-0" />
          <Tabs.Panel value={1} data-testid="panel-1" />
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');
      const [tab1, tab2] = screen.getAllByRole('tab');

      expect(root).toHaveAttribute('data-activation-direction', 'none');
      await user.click(tab2);

      expect(getPanel(1)).toHaveAttribute('data-activation-direction', 'right');
      expect(root).toHaveAttribute('data-activation-direction', 'right');

      await waitForSettledPanelTransitions();

      await user.click(tab1);

      expect(getPanel(0)).toHaveAttribute('data-activation-direction', 'left');
      expect(root).toHaveAttribute('data-activation-direction', 'left');
    });

    it('should set the `data-activation-direction` attribute on the tabs root with orientation=vertical', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root data-testid="root" orientation="vertical">
          <Tabs.List>
            <Tabs.Tab value={0} style={{ display: 'block' }} />
            <Tabs.Tab value={1} style={{ display: 'block' }} />
          </Tabs.List>
          <Tabs.Panel value={0} data-testid="panel-0" />
          <Tabs.Panel value={1} data-testid="panel-1" />
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');
      const [tab1, tab2] = screen.getAllByRole('tab');

      expect(root).toHaveAttribute('data-activation-direction', 'none');
      await user.click(tab2);

      expect(getPanel(1)).toHaveAttribute('data-activation-direction', 'down');
      expect(root).toHaveAttribute('data-activation-direction', 'down');

      await waitForSettledPanelTransitions();

      await user.click(tab1);

      expect(getPanel(0)).toHaveAttribute('data-activation-direction', 'up');
      expect(root).toHaveAttribute('data-activation-direction', 'up');
    });

    it('should update `data-activation-direction` on programmatic value changes with orientation=horizontal', () => {
      const [value, setValue] = createSignal(0);
      render(() => (
        <Tabs.Root data-testid="root" value={value()}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
          <Tabs.Panel value={0} data-testid="panel-0" />
          <Tabs.Panel value={1} data-testid="panel-1" />
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');
      const tabs = screen.getAllByRole('tab');
      expect(root).toHaveAttribute('data-activation-direction', 'none');
      expect(tabs[0]).toHaveAttribute('data-activation-direction', 'none');

      setValue(1);
      flush();

      expect(getPanel(1)).toHaveAttribute('data-activation-direction', 'right');
      expect(root).toHaveAttribute('data-activation-direction', 'right');
      expect(tabs[1]).toHaveAttribute('data-activation-direction', 'right');

      setValue(0);
      flush();

      expect(getPanel(0)).toHaveAttribute('data-activation-direction', 'left');
      expect(root).toHaveAttribute('data-activation-direction', 'left');
      expect(tabs[0]).toHaveAttribute('data-activation-direction', 'left');
    });

    it('should update `data-activation-direction` on programmatic value changes with orientation=vertical', () => {
      const [value, setValue] = createSignal(0);
      render(() => (
        <Tabs.Root data-testid="root" value={value()} orientation="vertical">
          <Tabs.List>
            <Tabs.Tab value={0} style={{ display: 'block' }} />
            <Tabs.Tab value={1} style={{ display: 'block' }} />
          </Tabs.List>
          <Tabs.Panel value={0} data-testid="panel-0" />
          <Tabs.Panel value={1} data-testid="panel-1" />
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');
      const tabs = screen.getAllByRole('tab');
      expect(root).toHaveAttribute('data-activation-direction', 'none');
      expect(tabs[0]).toHaveAttribute('data-activation-direction', 'none');

      setValue(1);
      flush();

      expect(getPanel(1)).toHaveAttribute('data-activation-direction', 'down');
      expect(root).toHaveAttribute('data-activation-direction', 'down');
      expect(tabs[1]).toHaveAttribute('data-activation-direction', 'down');

      setValue(0);
      flush();

      expect(getPanel(0)).toHaveAttribute('data-activation-direction', 'up');
      expect(root).toHaveAttribute('data-activation-direction', 'up');
      expect(tabs[0]).toHaveAttribute('data-activation-direction', 'up');
    });

    it('keeps activation direction none after automatic disabled fallback', async () => {
      const [disableFirst, setDisableFirst] = createSignal(false);
      render(() => (
        <Tabs.Root data-testid="root" defaultValue={0}>
          <Tabs.List>
            <Tabs.Tab value={0} disabled={disableFirst()}>
              Tab 0
            </Tabs.Tab>
            <Tabs.Tab value={1}>Tab 1</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value={0}>Panel 0</Tabs.Panel>
          <Tabs.Panel value={1}>Panel 1</Tabs.Panel>
        </Tabs.Root>
      ));

      setDisableFirst(true);
      flush();

      await waitFor(() => {
        expect(screen.getAllByRole('tab')[1]).toHaveAttribute('aria-selected', 'true');
      });
      expect(screen.getByTestId('root')).toHaveAttribute('data-activation-direction', 'none');
    });

    it('resets `data-activation-direction` when the selection is cleared and restored', () => {
      const [value, setValue] = createSignal<number | null>(0);
      render(() => (
        <Tabs.Root data-testid="root" value={value()}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
            <Tabs.Indicator data-testid="indicator" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');

      setValue(1);
      flush();
      expect(root).toHaveAttribute('data-activation-direction', 'right');

      // Clearing the selection is not a directional transition.
      setValue(null);
      flush();
      expect(root).toHaveAttribute('data-activation-direction', 'none');
      expect(screen.queryByTestId('indicator')).toBe(null);

      // Neither is selecting a tab again from a cleared state.
      setValue(0);
      flush();
      expect(root).toHaveAttribute('data-activation-direction', 'none');
      expect(screen.getByTestId('indicator')).not.toBe(null);
    });

    it('should update `data-activation-direction` on programmatic change after a canceled click', async () => {
      const { user } = setup();
      const [value, setValue] = createSignal(0);
      render(() => (
        <Tabs.Root
          data-testid="root"
          value={value()}
          onValueChange={(_value, eventDetails) => {
            eventDetails.cancel();
          }}
        >
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
          <Tabs.Panel value={0} />
          <Tabs.Panel value={1} />
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');
      const [, tab2] = screen.getAllByRole('tab');

      // Click is canceled — value stays at 0
      await user.click(tab2);
      expect(root).toHaveAttribute('data-activation-direction', 'none');

      // A later programmatic change should still compute direction correctly
      setValue(1);
      flush();

      expect(root).toHaveAttribute('data-activation-direction', 'right');
    });

    it('should update `data-activation-direction` on programmatic change after a controlled parent ignores click', async () => {
      const { user } = setup();
      const [value, setValue] = createSignal(0);
      render(() => (
        <Tabs.Root data-testid="root" value={value()} onValueChange={() => {}}>
          <Tabs.List>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
          </Tabs.List>
          <Tabs.Panel value={0} />
          <Tabs.Panel value={1} />
        </Tabs.Root>
      ));

      const root = screen.getByTestId('root');
      const [, tab2] = screen.getAllByRole('tab');

      // Click fires onValueChange but parent doesn't update value
      await user.click(tab2);

      // A later programmatic change should still compute direction correctly
      setValue(1);
      flush();

      expect(root).toHaveAttribute('data-activation-direction', 'right');
    });

    it('should compute correct direction when adding and selecting a new tab in one controlled update', async () => {
      const { user } = setup();
      function DynamicTabs() {
        const [tabs, setTabs] = createSignal([0, 1]);
        const [value, setValue] = createSignal(0);

        return (
          <div>
            <button
              type="button"
              onClick={() => {
                setTabs([0, 1, 2]);
                setValue(2);
              }}
            >
              Add and Select
            </button>
            <Tabs.Root data-testid="root" value={value()}>
              <Tabs.List>
                <For each={tabs()}>{(tab) => <Tabs.Tab value={tab} />}</For>
              </Tabs.List>
              <For each={tabs()}>
                {(tab) => <Tabs.Panel value={tab} data-testid={`panel-${tab}`} />}
              </For>
            </Tabs.Root>
          </div>
        );
      }

      render(() => <DynamicTabs />);

      const root = screen.getByTestId('root');
      expect(root).toHaveAttribute('data-activation-direction', 'none');

      await user.click(screen.getByText('Add and Select'));

      expect(getPanel(2)).toHaveAttribute('data-activation-direction', 'right');
      expect(root).toHaveAttribute('data-activation-direction', 'right');
    });

    it('should compute correct direction on final render when adding and selecting a new tab in one controlled update with out of order string values', async () => {
      const { user } = setup();
      function DynamicTabs() {
        const [tabs, setTabs] = createSignal(['Overview', 'Projects']);
        const [value, setValue] = createSignal('Overview');

        return (
          <div>
            <button
              type="button"
              onClick={() => {
                setTabs(['Overview', 'Projects', 'Account']);
                setValue('Account');
              }}
            >
              Add and Select
            </button>
            <Tabs.Root data-testid="root" value={value()}>
              <Tabs.List>
                <For each={tabs()}>{(tab) => <Tabs.Tab value={tab} />}</For>
              </Tabs.List>
              <For each={tabs()}>
                {(tab) => <Tabs.Panel value={tab} data-testid={`panel-${tab}`} />}
              </For>
            </Tabs.Root>
          </div>
        );
      }

      render(() => <DynamicTabs />);

      const root = screen.getByTestId('root');
      expect(root).toHaveAttribute('data-activation-direction', 'none');

      await user.click(screen.getByText('Add and Select'));

      expect(getPanel('Account')).toHaveAttribute('data-activation-direction', 'right');
      expect(root).toHaveAttribute('data-activation-direction', 'right');
    });
  });

  describe('nested tabs', () => {
    it('keeps a nested root independent from the one hosting its panel', async () => {
      const { user } = setup();
      render(() => (
        <Tabs.Root defaultValue="outer-1">
          <Tabs.List data-testid="outer-list">
            <Tabs.Tab value="outer-1">Outer 1</Tabs.Tab>
            <Tabs.Tab value="outer-2">Outer 2</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="outer-1" data-testid="outer-panel-1">
            <Tabs.Root defaultValue="inner-1">
              <Tabs.List data-testid="inner-list">
                <Tabs.Tab value="inner-1">Inner 1</Tabs.Tab>
                <Tabs.Tab value="inner-2">Inner 2</Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value="inner-1">Inner panel 1</Tabs.Panel>
              <Tabs.Panel value="inner-2">Inner panel 2</Tabs.Panel>
            </Tabs.Root>
          </Tabs.Panel>
          <Tabs.Panel value="outer-2">Outer panel 2</Tabs.Panel>
        </Tabs.Root>
      ));

      const [outerTab1, outerTab2] = within(screen.getByTestId('outer-list')).getAllByRole('tab');
      const [innerTab1, innerTab2] = within(screen.getByTestId('inner-list')).getAllByRole('tab');

      const outerPanel1 = screen.getByTestId('outer-panel-1');
      const innerPanel1 = screen.getByText('Inner panel 1');

      // Each root wires its own tabs and panels together.
      expect(outerTab1).toHaveAttribute('aria-controls', outerPanel1.id);
      expect(innerTab1).toHaveAttribute('aria-controls', innerPanel1.id);
      expect(innerPanel1).toHaveAttribute('aria-labelledby', innerTab1.id);

      // Arrow keys within the nested list stay within the nested list.
      focus(innerTab1);
      await user.keyboard('{ArrowRight}');

      expect(innerTab2).toHaveFocus();
      expect(innerTab2).toHaveAttribute('aria-selected', 'false');

      await user.keyboard('{Enter}');

      expect(innerTab2).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText('Inner panel 2')).not.toHaveAttribute('hidden');
      expect(outerTab1).toHaveAttribute('aria-selected', 'true');
      expect(outerTab2).toHaveAttribute('aria-selected', 'false');

      // Selecting an outer tab unmounts the nested root along with its panel.
      await user.click(outerTab2);

      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('inner-list')).toBe(null);
      });
      expect(screen.getByText('Outer panel 2')).not.toHaveAttribute('hidden');
    });
  });

  describe('popups', () => {
    it('works inside Popover', async () => {
      const { user } = setup();
      function ExamplePopover() {
        return (
          <Popover.Root>
            <Popover.Trigger>Open</Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner sideOffset={8}>
                <Popover.Popup>
                  <Tabs.Root defaultValue="overview">
                    <Tabs.List>
                      <Tabs.Tab value="overview">Overview</Tabs.Tab>
                      <Tabs.Tab value="projects">Projects</Tabs.Tab>
                      <Tabs.Tab value="account">Account</Tabs.Tab>
                    </Tabs.List>
                    <Tabs.Panel value="overview" />
                    <Tabs.Panel value="projects" />
                    <Tabs.Panel value="account" />
                  </Tabs.Root>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
      }

      render(() => <ExamplePopover />);

      const trigger = screen.getByRole('button', { name: 'Open' });

      await user.click(trigger);

      await waitFor(() => {
        flush();
        expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
      });

      await user.keyboard('{ArrowRight}');

      const tab2 = screen.getByRole('tab', { name: 'Projects' });
      await waitFor(() => {
        expect(tab2).toHaveFocus();
      });
    });

    it('works inside Dialog', async () => {
      const { user } = setup();
      function ExampleDialog() {
        return (
          <Dialog.Root>
            <Dialog.Trigger>Open</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Popup>
                <Tabs.Root defaultValue="overview">
                  <Tabs.List>
                    <Tabs.Tab value="overview">Overview</Tabs.Tab>
                    <Tabs.Tab value="projects">Projects</Tabs.Tab>
                    <Tabs.Tab value="account">Account</Tabs.Tab>
                  </Tabs.List>
                  <Tabs.Panel value="overview" />
                  <Tabs.Panel value="projects" />
                  <Tabs.Panel value="account" />
                </Tabs.Root>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        );
      }

      render(() => <ExampleDialog />);

      const trigger = screen.getByRole('button', { name: 'Open' });

      await user.click(trigger);

      await waitFor(() => {
        flush();
        expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
      });
      await user.keyboard('{ArrowRight}');

      const tab2 = screen.getByRole('tab', { name: 'Projects' });
      await waitFor(() => {
        expect(tab2).toHaveFocus();
      });
    });
  });

  describe('highlight synchronization on external value change relative to focus', () => {
    it.each([true, false])(
      'keeps controlled async activation and focus aligned with activateOnFocus=%s',
      async (activateOnFocus) => {
        const { user } = setup();
        const onValueChange = vi.fn();

        function App() {
          const [value, setValue] = createSignal(0);
          return (
            <Tabs.Root
              value={value()}
              onValueChange={(nextValue) => {
                onValueChange(nextValue);
                Promise.resolve().then(() => setValue(nextValue));
              }}
            >
              <Tabs.List activateOnFocus={activateOnFocus}>
                <Tabs.Tab value={0}>First</Tabs.Tab>
                <Tabs.Tab value={1} disabled>
                  Disabled
                </Tabs.Tab>
                <Tabs.Tab value={2}>Third</Tabs.Tab>
              </Tabs.List>
            </Tabs.Root>
          );
        }

        render(() => <App />);
        const [firstTab, disabledTab, thirdTab] = screen.getAllByRole('tab');

        focus(firstTab);
        await user.keyboard('{ArrowRight}');
        expect(disabledTab).toHaveFocus();
        expect(firstTab).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{ArrowRight}');
        expect(thirdTab).toHaveFocus();

        // Without activateOnFocus, focusing the tab must not select it until Enter is pressed.
        expect(onValueChange.mock.calls).toEqual(activateOnFocus ? [[2]] : []);
        if (!activateOnFocus) {
          await user.keyboard('{Enter}');
        }

        await waitFor(() => {
          flush();
          expect(thirdTab).toHaveAttribute('aria-selected', 'true');
        });
        expect(thirdTab).toHaveFocus();
        expect(onValueChange).toHaveBeenCalledWith(2);
      },
    );

    it('when focus is outside the tablist, highlight follows the new active tab (tabIndex=0 moves)', async () => {
      const [value, setValue] = createSignal(0);
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List activateOnFocus={false}>
            <Tabs.Tab value={0} />
            <Tabs.Tab value={1} />
            <Tabs.Tab value={2} />
          </Tabs.List>
        </Tabs.Root>
      ));

      const [firstTab, secondTab, thirdTab] = screen.getAllByRole('tab');

      expect(firstTab.tabIndex).toBe(0);

      setValue(2);
      flush();
      await flushMicrotasks();

      expect(firstTab.tabIndex).toBe(-1);
      expect(secondTab.tabIndex).toBe(-1);
      expect(thirdTab.tabIndex).toBe(0);

      setValue(1);
      flush();
      await flushMicrotasks();

      expect(firstTab.tabIndex).toBe(-1);
      expect(secondTab.tabIndex).toBe(0);
      expect(thirdTab.tabIndex).toBe(-1);
    });

    it('when focus is inside the tablist, highlight stays put on external change and arrow keys continue from the focused tab', async () => {
      const [value, setValue] = createSignal(0);
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List activateOnFocus={false}>
            <Tabs.Tab value={0}>Tab 1</Tabs.Tab>
            <Tabs.Tab value={1}>Tab 2</Tabs.Tab>
            <Tabs.Tab value={2}>Tab 3</Tabs.Tab>
          </Tabs.List>
        </Tabs.Root>
      ));

      const [firstTab, secondTab, thirdTab] = screen.getAllByRole('tab');

      focus(firstTab);
      expect(firstTab).toHaveProperty('tabIndex', 0);

      setValue(2);
      flush();
      await flushMicrotasks();

      // Highlight should not change (still on first tab), but selection did
      expect(firstTab.tabIndex).toBe(0);
      expect(secondTab.tabIndex).toBe(-1);
      expect(thirdTab.tabIndex).toBe(-1);
      expect(firstTab).toHaveAttribute('aria-selected', 'false');
      expect(thirdTab).toHaveAttribute('aria-selected', 'true');

      // Arrow navigation should continue from the highlighted tab
      fireEvent.keyDown(firstTab, { key: 'ArrowRight' });
      await flushMicrotasks();

      expect(secondTab).toHaveFocus();
      // Selection remains the externally-set tab since activateOnFocus=false
      expect(thirdTab).toHaveAttribute('aria-selected', 'true');
      expect(secondTab).toHaveAttribute('aria-selected', 'false');
    });
  });
});
