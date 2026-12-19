// Port of packages/react/src/tabs/indicator/TabsIndicator.test.tsx
// Upstream's 'rendering' block runs only in the browser (real layout). Here JSDOM gets a mocked
// layout (tabs laid out in a row inside the list, widths from their inline style, 30px high) and
// a controllable ResizeObserver, so the CSS-variable, resize and multi-indicator cases run.
// Dropped: the transform/rotation/flip/scale cases
// (need real CSS layout and transforms); 'keeps observing a tab whose rendered element type
// changes' (Solid reads `render` once); the 'perf' render-count case becomes a check that the
// render function runs once (with 20 tabs instead of 100: the mocked layout is quadratic);
// 'pre-hydration rendering' / 'pre-hydration script execution'
// (React SSR/hydration; `PrehydrationScript` is not ported).
import { afterEach, beforeEach, expect, describe, it, vi } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import { flush, render, screen, waitFor } from 'test-utils';
import { Tabs } from '..';
import { describeConformance } from '../../../test/describeConformance';

const TAB_HEIGHT = 30;
const DEFAULT_TAB_WIDTH = 100;

function tabWidth(tab: HTMLElement) {
  const width = parseFloat(tab.style.width);
  return Number.isFinite(width) ? width : DEFAULT_TAB_WIDTH;
}

function getTabs(list: Element) {
  return Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'));
}

function layout(element: HTMLElement) {
  if (element.getAttribute('role') === 'tablist') {
    const width = getTabs(element).reduce((sum, tab) => sum + tabWidth(tab), 0);
    return { left: 0, top: 0, width, height: TAB_HEIGHT };
  }
  const list = element.getAttribute('role') === 'tab' ? element.closest('[role="tablist"]') : null;
  if (list) {
    let left = 0;
    for (const tab of getTabs(list)) {
      if (tab === element) {
        break;
      }
      left += tabWidth(tab);
    }
    return { left, top: 0, width: tabWidth(element), height: TAB_HEIGHT };
  }
  return { left: 0, top: 0, width: 0, height: 0 };
}

class MockResizeObserver {
  static instances = new Set<MockResizeObserver>();

  static trigger() {
    MockResizeObserver.instances.forEach((instance) => instance.callback([], instance as any));
    flush();
  }

  constructor(private callback: ResizeObserverCallback) {
    MockResizeObserver.instances.add(this);
  }

  observe() {}

  unobserve() {}

  disconnect() {
    MockResizeObserver.instances.delete(this);
  }
}

function installLayout() {
  const proto = HTMLElement.prototype;
  const spies = [
    vi.spyOn(proto, 'offsetLeft', 'get').mockImplementation(function offsetLeft(this: HTMLElement) {
      return layout(this).left;
    }),
    vi.spyOn(proto, 'offsetTop', 'get').mockImplementation(function offsetTop(this: HTMLElement) {
      return layout(this).top;
    }),
    vi
      .spyOn(proto, 'offsetWidth', 'get')
      .mockImplementation(function offsetWidth(this: HTMLElement) {
        return layout(this).width;
      }),
    vi
      .spyOn(proto, 'offsetHeight', 'get')
      .mockImplementation(function offsetHeight(this: HTMLElement) {
        return layout(this).height;
      }),
    vi
      .spyOn(proto, 'offsetParent', 'get')
      .mockImplementation(function offsetParent(this: HTMLElement) {
        return this.getAttribute('role') === 'tab' ? this.closest('[role="tablist"]') : null;
      }),
    vi
      .spyOn(Element.prototype, 'scrollWidth', 'get')
      .mockImplementation(function scrollWidth(this: Element) {
        return layout(this as HTMLElement).width;
      }),
    vi
      .spyOn(Element.prototype, 'scrollHeight', 'get')
      .mockImplementation(function scrollHeight(this: Element) {
        return layout(this as HTMLElement).height;
      }),
    vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function getBoundingClientRect(this: Element) {
        const { left, top, width, height } = layout(this as HTMLElement);
        return DOMRect.fromRect({ x: left, y: top, width, height });
      }),
  ];
  return () => spies.forEach((spy) => spy.mockRestore());
}

function expectBubblePositionVariables(bubble: HTMLElement, tabList: HTMLElement, tab: HTMLElement) {
  const list = layout(tabList);
  const { left, top, width, height } = layout(tab);
  expect(bubble.style.getPropertyValue('--active-tab-left')).toBe(`${left}px`);
  expect(bubble.style.getPropertyValue('--active-tab-top')).toBe(`${top}px`);
  expect(bubble.style.getPropertyValue('--active-tab-right')).toBe(`${list.width - left - width}px`);
  expect(bubble.style.getPropertyValue('--active-tab-bottom')).toBe(
    `${list.height - top - height}px`,
  );
  expect(bubble.style.getPropertyValue('--active-tab-width')).toBe(`${width}px`);
  expect(bubble.style.getPropertyValue('--active-tab-height')).toBe(`${height}px`);
}

describe('<Tabs.Indicator />', () => {
  describeConformance((props) => <Tabs.Indicator {...props} />, () => ({
    render: (node) => {
      return render(() => (
        <Tabs.Root defaultValue={1}>
          <Tabs.List>
            <Tabs.Tab value={1} />
            {node()}
          </Tabs.List>
        </Tabs.Root>
      ));
    },
    refInstanceof: window.HTMLSpanElement,
    testRenderPropWith: 'div',
  }));

  it('renders a span with the ref and class', () => {
    let ref: HTMLElement | undefined;
    render(() => (
      <Tabs.Root defaultValue={1}>
        <Tabs.List>
          <Tabs.Tab value={1} />
          <Tabs.Indicator data-testid="bubble" ref={(el) => (ref = el)} class="bubble" />
        </Tabs.List>
      </Tabs.Root>
    ));
    const bubble = screen.getByTestId('bubble');
    expect(bubble.tagName).toBe('SPAN');
    expect(bubble).toHaveClass('bubble');
    expect(bubble).toHaveAttribute('role', 'presentation');
    expect(ref).toBe(bubble);
  });

  it('exposes null active tab state when the selected value has no matching tab', async () => {
    const indicatorStates: Tabs.Indicator.State[] = [];

    render(() => (
      <Tabs.Root value="missing">
        <Tabs.List>
          <Tabs.Tab value="one">One</Tabs.Tab>
          <Tabs.Indicator
            render={(props, state) => {
              indicatorStates.push(state);
              return <span data-testid="bubble" {...props} />;
            }}
          />
        </Tabs.List>
      </Tabs.Root>
    ));

    // Solid: the render function runs once and receives a live state object.
    await waitFor(() => {
      expect(indicatorStates.length).toBe(1);
    });

    const state = indicatorStates.at(-1)!;
    expect(state.activeTabPosition).toBe(null);
    expect(state.activeTabSize).toBe(null);
    expect(screen.getByTestId('bubble')).toHaveAttribute('hidden');
  });

  it('should not render when no tab is active', () => {
    render(() => (
      <Tabs.Root value={null}>
        <Tabs.List>
          <Tabs.Indicator data-testid="bubble" />
        </Tabs.List>
      </Tabs.Root>
    ));

    expect(screen.queryByTestId('bubble')).toBe(null);
  });

  it('is hidden while the active tab has no size', () => {
    render(() => (
      <Tabs.Root value={1}>
        <Tabs.List>
          <Tabs.Tab value={1}>One</Tabs.Tab>
          <Tabs.Indicator data-testid="bubble" />
        </Tabs.List>
      </Tabs.Root>
    ));

    // JSDOM without a mocked layout: every size is 0.
    expect(screen.getByTestId('bubble')).toHaveAttribute('hidden');
  });

  describe('rendering', () => {
    let restoreLayout: () => void;
    const OriginalResizeObserver = globalThis.ResizeObserver;

    beforeEach(() => {
      restoreLayout = installLayout();
      globalThis.ResizeObserver = MockResizeObserver as any;
    });

    afterEach(() => {
      restoreLayout();
      globalThis.ResizeObserver = OriginalResizeObserver;
      MockResizeObserver.instances.clear();
    });

    it('should set CSS variables corresponding to the active tab', () => {
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List>
            <Tabs.Tab value={1}>One</Tabs.Tab>
            <Tabs.Tab value={2}>Two</Tabs.Tab>
            <Tabs.Tab value={3}>Three</Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabs = screen.getAllByRole('tab');
      const tabList = screen.getByRole('tablist');

      expectBubblePositionVariables(bubble, tabList, tabs[1]);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('exposes the active tab position and size in the state', () => {
      let indicatorState: Tabs.Indicator.State | undefined;
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List>
            <Tabs.Tab value={1}>One</Tabs.Tab>
            <Tabs.Tab value={2}>Two</Tabs.Tab>
            <Tabs.Indicator
              render={(props, state) => {
                indicatorState = state;
                return <span {...props} />;
              }}
            />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(indicatorState!.activeTabPosition).toEqual({ left: 100, right: 0, top: 0, bottom: 0 });
      expect(indicatorState!.activeTabSize).toEqual({ width: 100, height: TAB_HEIGHT });
    });

    it('should update the position and movement variables when the active tab changes', () => {
      const [value, setValue] = createSignal(2);
      render(() => (
        <Tabs.Root value={value()}>
          <Tabs.List>
            <Tabs.Tab value={1}>One</Tabs.Tab>
            <Tabs.Tab value={2}>Two</Tabs.Tab>
            <Tabs.Tab value={3}>Three</Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      setValue(3);
      flush();

      const bubble = screen.getByTestId('bubble');
      const tabs = screen.getAllByRole('tab');
      const tabList = screen.getByRole('tablist');

      expectBubblePositionVariables(bubble, tabList, tabs[2]);
      expect(bubble).toHaveAttribute('data-activation-direction', 'right');

      setValue(1);
      flush();

      expectBubblePositionVariables(bubble, tabList, tabs[0]);
      expect(bubble).toHaveAttribute('data-activation-direction', 'left');
    });

    it('updates position when a different tab resizes', () => {
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List data-testid="tab-list">
            <Tabs.Tab data-testid="first-tab" value={1} style={{ width: '100px' }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px' }}>
              Two
            </Tabs.Tab>
            <Tabs.Tab value={3} style={{ width: '100px' }}>
              Three
            </Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');
      const firstTab = screen.getByTestId('first-tab');
      const activeTab = screen.getAllByRole('tab')[1];

      expectBubblePositionVariables(bubble, tabList, activeTab);

      firstTab.setAttribute('style', 'width: 140px;');
      MockResizeObserver.trigger();

      expect(bubble.style.getPropertyValue('--active-tab-left')).toBe('140px');
      expectBubblePositionVariables(bubble, tabList, activeTab);
    });

    it('updates position when a new tab is inserted and then resized', () => {
      const [insertedTabWidth, setInsertedTabWidth] = createSignal<number | null>(null);
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List data-testid="tab-list">
            <Show when={insertedTabWidth() != null}>
              <Tabs.Tab
                data-testid="inserted-tab"
                value={0}
                style={{ width: `${insertedTabWidth()}px` }}
              >
                Inserted
              </Tabs.Tab>
            </Show>
            <Tabs.Tab value={1} style={{ width: '100px' }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px' }}>
              Two
            </Tabs.Tab>
            <Tabs.Tab value={3} style={{ width: '100px' }}>
              Three
            </Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');

      expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));

      setInsertedTabWidth(60);
      flush();
      MockResizeObserver.trigger();

      const insertedTab = screen.getByTestId('inserted-tab');
      expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      expect(bubble.style.getPropertyValue('--active-tab-left')).toBe('160px');

      insertedTab.setAttribute('style', 'width: 120px;');
      MockResizeObserver.trigger();

      expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      expect(bubble.style.getPropertyValue('--active-tab-left')).toBe('220px');
    });

    it('updates all indicators when a different tab resizes', () => {
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List data-testid="tab-list">
            <Tabs.Tab data-testid="first-tab" value={1} style={{ width: '100px' }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px' }}>
              Two
            </Tabs.Tab>
            <Tabs.Tab value={3} style={{ width: '100px' }}>
              Three
            </Tabs.Tab>
            <Tabs.Indicator data-testid="bubble-1" />
            <Tabs.Indicator data-testid="bubble-2" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble1 = screen.getByTestId('bubble-1');
      const bubble2 = screen.getByTestId('bubble-2');
      const tabList = screen.getByTestId('tab-list');
      const firstTab = screen.getByTestId('first-tab');
      const activeTab = screen.getAllByRole('tab')[1];

      expectBubblePositionVariables(bubble1, tabList, activeTab);
      expectBubblePositionVariables(bubble2, tabList, activeTab);

      firstTab.setAttribute('style', 'width: 140px;');
      MockResizeObserver.trigger();

      expectBubblePositionVariables(bubble1, tabList, activeTab);
      expectBubblePositionVariables(bubble2, tabList, activeTab);
      expect(bubble2.style.getPropertyValue('--active-tab-left')).toBe('140px');
    });

    it('perf: single tab resize does not re-run the render function', () => {
      const renderIndicatorSpy = vi.fn();
      const tabValues = Array.from({ length: 20 }, (_, i) => i + 1);

      render(() => (
        <Tabs.Root value={10}>
          <Tabs.List data-testid="tab-list">
            <For each={tabValues}>
              {(value) => (
                <Tabs.Tab data-testid={`tab-${value}`} value={value} style={{ width: '120px' }}>
                  {value}
                </Tabs.Tab>
              )}
            </For>
            <Tabs.Indicator
              data-testid="bubble"
              render={(props) => {
                renderIndicatorSpy();
                return <span {...props} />;
              }}
            />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');

      expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));

      screen.getByTestId('tab-1').setAttribute('style', 'width: 180px;');
      MockResizeObserver.trigger();

      expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      expect(renderIndicatorSpy).toHaveBeenCalledTimes(1);
    });
  });
});
