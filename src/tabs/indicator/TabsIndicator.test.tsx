// Port of packages/react/src/tabs/indicator/TabsIndicator.test.tsx
// Solid: the 'pre-hydration rendering' cases server-render TabsIndicator.fixtures.tsx. Upstream
// runs two of them in jsdom only, because its browser build stubs the script body; the server
// render here always runs in Node, so they run in both environments.
import { afterEach, expect, vi, describe, it } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import { Dynamic, type JSX } from '@solidjs/web';
import { flush, render, renderToString, screen, waitFor } from 'test-utils';
import { IndicatorBeforeHydration } from './TabsIndicator.fixtures';
import { script as generatedPrehydrationScript } from './prehydrationScript.min';
import { Tabs } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';
import { getCssDimensions } from '../../utils/getCssDimensions';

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

  it('exposes null active tab state when the selected value has no matching tab', async () => {
    const indicatorStates: Tabs.Indicator.State[] = [];

    function renderIndicator(props: JSX.HTMLAttributes<HTMLSpanElement>, state: Tabs.Indicator.State) {
      indicatorStates.push(state);
      return <span data-testid="bubble" {...props} />;
    }

    render(() => (
      <Tabs.Root value="missing">
        <Tabs.List>
          <Tabs.Tab value="one">One</Tabs.Tab>
          <Tabs.Indicator render={renderIndicator} />
        </Tabs.List>
      </Tabs.Root>
    ));

    // Solid: the render function runs once and receives a live state object, so there is no
    // second render to wait for.
    await waitFor(() => {
      expect(indicatorStates.length).toBeGreaterThan(0);
    });

    const state = indicatorStates.at(-1)!;
    expect(state.activeTabPosition).toBe(null);
    expect(state.activeTabSize).toBe(null);
    expect(screen.getByTestId('bubble')).toHaveAttribute('hidden');
  });

  describe.skipIf(isJSDOM)('rendering', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should not render when no tab is active', async () => {
      render(() => (
        <Tabs.Root value={null}>
          <Tabs.List>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      expect(screen.queryByTestId('bubble')).toBe(null);
    });

    function expectSize(actual: string, expected: number) {
      const actualNumber = parseFloat(actual);
      expect(Math.abs(actualNumber - expected)).toBeLessThanOrEqual(0.01);
    }

    function expectBubblePositionVariables(
      bubble: HTMLElement,
      tabList: HTMLElement,
      activeTab: HTMLElement,
    ) {
      const tabRect = activeTab.getBoundingClientRect();
      const tabListRect = tabList.getBoundingClientRect();
      const { width: tabWidth, height: tabHeight } = getCssDimensions(activeTab);
      const { width: tabListWidth, height: tabListHeight } = getCssDimensions(tabList);
      const scaleX = tabListWidth > 0 ? tabListRect.width / tabListWidth : 1;
      const scaleY = tabListHeight > 0 ? tabListRect.height / tabListHeight : 1;

      const relativeLeft =
        (tabRect.left - tabListRect.left) / scaleX + tabList.scrollLeft - tabList.clientLeft;
      const relativeTop =
        (tabRect.top - tabListRect.top) / scaleY + tabList.scrollTop - tabList.clientTop;
      const relativeRight = tabList.scrollWidth - relativeLeft - tabWidth;
      const relativeBottom = tabList.scrollHeight - relativeTop - tabHeight;

      const bubbleComputedStyle = window.getComputedStyle(bubble);
      const actualLeft = bubbleComputedStyle.getPropertyValue('--active-tab-left');
      const actualRight = bubbleComputedStyle.getPropertyValue('--active-tab-right');
      const actualTop = bubbleComputedStyle.getPropertyValue('--active-tab-top');
      const actualBottom = bubbleComputedStyle.getPropertyValue('--active-tab-bottom');
      const actualWidth = bubbleComputedStyle.getPropertyValue('--active-tab-width');
      const actualHeight = bubbleComputedStyle.getPropertyValue('--active-tab-height');

      expectSize(actualLeft, relativeLeft);
      expectSize(actualRight, relativeRight);
      expectSize(actualTop, relativeTop);
      expectSize(actualBottom, relativeBottom);
      expectSize(actualWidth, tabWidth);
      expectSize(actualHeight, tabHeight);
    }

    // Styles that turn the indicator into a box laid over the active tab using the CSS
    // variables it exposes — mirrors how consumers position it (see the demos).
    const STYLED_INDICATOR_CSS = `
      [data-testid="bubble"] {
        position: absolute;
        top: 0;
        left: 0;
        width: var(--active-tab-width);
        height: var(--active-tab-height);
        transform: translate(var(--active-tab-left), var(--active-tab-top));
      }
    `;

    // Activates the last tab on purpose: its offset is non-zero, so if the rect-based path
    // were (wrongly) used under rotation the indicator would land visibly off. The first
    // tab sits at (0, 0) and would be matched even by the buggy math.
    function renderTransformedTabs(
      wrapperStyle: JSX.CSSProperties,
      tabsListStyle: JSX.CSSProperties = { display: 'flex', position: 'relative' },
    ) {
      return render(() => (
        <>
          <style>{STYLED_INDICATOR_CSS}</style>
          <div style={wrapperStyle}>
            <Tabs.Root value={3}>
              <Tabs.List style={tabsListStyle}>
                <Tabs.Tab value={1} style={{ width: '80px', height: '32px' }}>
                  One
                </Tabs.Tab>
                <Tabs.Tab value={2} style={{ width: '80px', height: '32px' }}>
                  Two
                </Tabs.Tab>
                <Tabs.Tab value={3} style={{ width: '80px', height: '32px' }}>
                  Three
                </Tabs.Tab>
                <Tabs.Indicator data-testid="bubble" />
              </Tabs.List>
            </Tabs.Root>
          </div>
        </>
      ));
    }

    function waitForEdgesToMatch(
      edge: 'left' | 'top' | 'right' | 'bottom',
      bubble: HTMLElement,
      activeTab: HTMLElement,
    ) {
      return waitFor(() => {
        const bubbleRect = bubble.getBoundingClientRect();
        const tabRect = activeTab.getBoundingClientRect();
        expect(Math.abs(bubbleRect[edge] - tabRect[edge])).toBeLessThanOrEqual(1);
      });
    }

    // Waits until the rendered indicator's box coincides with the active tab's box.
    // Both share the ancestor transform, so when the indicator is positioned correctly
    // their on-screen rects coincide — regardless of the transform.
    async function waitForBubbleToOverlapActiveTab(bubble: HTMLElement, activeTab: HTMLElement) {
      await waitForEdgesToMatch('left', bubble, activeTab);
      await waitForEdgesToMatch('top', bubble, activeTab);
      await waitForEdgesToMatch('right', bubble, activeTab);
      await waitForEdgesToMatch('bottom', bubble, activeTab);
    }

    it('should set CSS variables corresponding to the active tab', async () => {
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
      const activeTab = tabs[1];
      const tabList = screen.getByRole('tablist');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });
    });

    it('should update the position and movement variables when the active tab changes', async () => {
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
      let activeTab = tabs[2];
      const tabList = screen.getByRole('tablist');

      expectBubblePositionVariables(bubble, tabList, activeTab);

      setValue(1);
      flush();
      activeTab = tabs[0];
      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });
    });

    it('should update the position variables when the tab list is resized', async () => {
      const [style, setStyle] = createSignal<JSX.CSSProperties>({ width: '400px' });
      render(() => (
        <Tabs.Root value={1} style={style()}>
          <Tabs.List style={{ display: 'flex' }}>
            <Tabs.Tab value={1} style={{ flex: '1 1 auto' }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ flex: '1 1 auto' }}>
              Two
            </Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabs = screen.getAllByRole('tab');
      const activeTab = tabs[0];
      const tabList = screen.getByRole('tablist');

      expectBubblePositionVariables(bubble, tabList, activeTab);

      setStyle({ width: '800px' });
      flush();

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });
    });

    it('should account for scroll and border when the tab list is transformed', async () => {
      render(() => (
        <div style={{ transform: 'scale(1.5)' }}>
          <Tabs.Root value={3}>
            <Tabs.List
              data-testid="tab-list"
              style={{
                width: '240px',
                display: 'flex',
                gap: '8px',
                'overflow-x': 'auto',
                border: '6px solid black',
                padding: '4px',
              }}
            >
              <Tabs.Tab value={1} style={{ flex: '0 0 120px' }}>
                One
              </Tabs.Tab>
              <Tabs.Tab value={2} style={{ flex: '0 0 120px' }}>
                Two
              </Tabs.Tab>
              <Tabs.Tab value={3} style={{ flex: '0 0 120px' }}>
                Three
              </Tabs.Tab>
              <Tabs.Tab value={4} style={{ flex: '0 0 120px' }}>
                Four
              </Tabs.Tab>
              <Tabs.Tab value={5} style={{ flex: '0 0 120px' }}>
                Five
              </Tabs.Tab>
              <Tabs.Indicator data-testid="bubble" />
            </Tabs.List>
          </Tabs.Root>
        </div>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');
      const activeTab = screen.getAllByRole('tab')[2];

      tabList.scrollLeft = 80;

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });
    });

    it('accounts for a scrolled container between the tab list and the active tab', async () => {
      render(() => (
        <>
          <style>{STYLED_INDICATOR_CSS}</style>
          <Tabs.Root value={3}>
            <Tabs.List style={{ display: 'flex', position: 'relative' }}>
              {/* 240px of tabs inside a 200px viewport, so the container scrolls by 40px. */}
              <div
                data-testid="scroller"
                style={{ display: 'flex', width: '200px', 'overflow-x': 'auto' }}
              >
                <Tabs.Tab value={1} style={{ width: '80px', height: '32px', 'flex-shrink': 0 }}>
                  One
                </Tabs.Tab>
                <Tabs.Tab value={2} style={{ width: '80px', height: '32px', 'flex-shrink': 0 }}>
                  Two
                </Tabs.Tab>
                <Tabs.Tab value={3} style={{ width: '80px', height: '32px', 'flex-shrink': 0 }}>
                  Three
                </Tabs.Tab>
              </div>
              <Tabs.Indicator data-testid="bubble" />
            </Tabs.List>
          </Tabs.Root>
        </>
      ));

      const scroller = screen.getByTestId('scroller');
      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      scroller.scrollLeft = 40;
      // Scrolling on its own doesn't notify the indicator — only tab resizes do — so nudge the
      // active tab to flush the scrolled position through a recomputation.
      activeTab.style.width = '84px';

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
    });

    it('overlays the active tab when an ancestor has a 2D rotation', async () => {
      renderTransformedTabs({ transform: 'rotate(40deg)' });

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('overlays the active tab when an ancestor has a size-preserving flip', async () => {
      renderTransformedTabs({ transform: 'scaleX(-1)' });

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('sets transformed offsets relative to the tab list when the list is not the offset parent', async () => {
      renderTransformedTabs(
        { position: 'relative', transform: 'rotate(40deg)' },
        { display: 'flex', 'margin-left': '40px' },
      );

      const bubble = screen.getByTestId('bubble');

      await waitFor(() => {
        const bubbleComputedStyle = window.getComputedStyle(bubble);
        expectSize(bubbleComputedStyle.getPropertyValue('--active-tab-left'), 160);
      });
      await waitFor(() => {
        const bubbleComputedStyle = window.getComputedStyle(bubble);
        expectSize(bubbleComputedStyle.getPropertyValue('--active-tab-top'), 0);
      });
    });

    it('overlays the active tab when an ancestor uses the rotate longhand', async () => {
      renderTransformedTabs({ rotate: '40deg' });

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('overlays the active tab when an ancestor uses a flipping scale longhand', async () => {
      renderTransformedTabs({ scale: '-1 1' });

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('overlays the active tab when an ancestor has a 3D rotation (#4837)', async () => {
      renderTransformedTabs({ transform: 'perspective(600px) rotateY(35deg)' });

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('follows the active tab when it has its own transform translation', async () => {
      render(() => (
        <>
          <style>{STYLED_INDICATOR_CSS}</style>
          <Tabs.Root value={3}>
            <Tabs.List style={{ display: 'flex', position: 'relative' }}>
              <Tabs.Tab value={1} style={{ width: '80px', height: '32px' }}>
                One
              </Tabs.Tab>
              <Tabs.Tab value={2} style={{ width: '80px', height: '32px' }}>
                Two
              </Tabs.Tab>
              <Tabs.Tab
                value={3}
                style={{
                  width: '80px',
                  height: '32px',
                  transform: 'translateX(12px) translateY(4px)',
                }}
              >
                Three
              </Tabs.Tab>
              <Tabs.Indicator data-testid="bubble" />
            </Tabs.List>
          </Tabs.Root>
        </>
      ));

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
    });

    it('follows the active tab when it uses the translate longhand', async () => {
      render(() => (
        <>
          <style>{STYLED_INDICATOR_CSS}</style>
          <Tabs.Root value={3}>
            <Tabs.List style={{ display: 'flex', position: 'relative' }}>
              <Tabs.Tab value={1} style={{ width: '80px', height: '32px' }}>
                One
              </Tabs.Tab>
              <Tabs.Tab value={2} style={{ width: '80px', height: '32px' }}>
                Two
              </Tabs.Tab>
              <Tabs.Tab value={3} style={{ width: '80px', height: '32px', translate: '12px 4px' }}>
                Three
              </Tabs.Tab>
              <Tabs.Indicator data-testid="bubble" />
            </Tabs.List>
          </Tabs.Root>
        </>
      ));

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
    });

    it('follows the active tab when the translate longhand uses percentages', async () => {
      render(() => (
        <>
          <style>{STYLED_INDICATOR_CSS}</style>
          <Tabs.Root value={3}>
            <Tabs.List style={{ display: 'flex', position: 'relative' }}>
              <Tabs.Tab value={1} style={{ width: '80px', height: '32px' }}>
                One
              </Tabs.Tab>
              <Tabs.Tab value={2} style={{ width: '80px', height: '32px' }}>
                Two
              </Tabs.Tab>
              {/* 50% of 80px = 40px across, 25% of 32px = 8px down. */}
              <Tabs.Tab value={3} style={{ width: '80px', height: '32px', translate: '50% 25%' }}>
                Three
              </Tabs.Tab>
              <Tabs.Indicator data-testid="bubble" />
            </Tabs.List>
          </Tabs.Root>
        </>
      ));

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[2];

      await waitForBubbleToOverlapActiveTab(bubble, activeTab);
    });

    it('updates position when a different tab resizes', async () => {
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List
            data-testid="tab-list"
            style={{ width: '300px', display: 'flex', overflow: 'hidden' }}
          >
            <Tabs.Tab data-testid="first-tab" value={1} style={{ width: '100px', 'flex-shrink': 0 }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px', 'flex-shrink': 0 }}>
              Two
            </Tabs.Tab>
            <Tabs.Tab value={3} style={{ width: '100px', 'flex-shrink': 0 }}>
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

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });

      firstTab.setAttribute('style', 'width: 140px; flex-shrink: 0;');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });
    });

    it('keeps observing a tab whose rendered element type changes', async () => {
      // Solid: `render` is read once, so the element type switch happens inside the render
      // function (upstream swaps `render={asAnchor ? <a href="#one" /> : undefined}`).
      const [asAnchor, setAsAnchor] = createSignal(false);
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List
            data-testid="tab-list"
            style={{ width: '300px', display: 'flex', overflow: 'hidden' }}
          >
            <Tabs.Tab
              data-testid="first-tab"
              value={1}
              nativeButton={!asAnchor()}
              render={(props) => (
                <Dynamic
                  component={asAnchor() ? 'a' : 'button'}
                  href={asAnchor() ? '#one' : undefined}
                  {...props}
                />
              )}
              style={{ width: '100px', 'flex-shrink': 0 }}
            >
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px', 'flex-shrink': 0 }}>
              Two
            </Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');
      const activeTab = screen.getAllByRole('tab')[1];

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });

      setAsAnchor(true);
      flush();

      const swappedTab = screen.getByTestId('first-tab');
      expect(swappedTab.tagName).toBe('A');

      // Drain the resize entries the swap itself produces (the replaced element
      // collapses to 0x0), so the assertion below can only be satisfied by the
      // observer having followed the tab to its new element.
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });

      swappedTab.setAttribute('style', 'width: 160px; flex-shrink: 0;');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, activeTab);
      });
    });

    it('falls back to offset positions when the tab list is scaled to zero', async () => {
      render(() => (
        <div style={{ transform: 'scale(0)' }}>
          <Tabs.Root value={2}>
            <Tabs.List
              data-testid="tab-list"
              style={{
                position: 'relative',
                width: '300px',
                display: 'flex',
                overflow: 'hidden',
              }}
            >
              <Tabs.Tab value={1} style={{ width: '100px', 'flex-shrink': 0 }}>
                One
              </Tabs.Tab>
              <Tabs.Tab value={2} style={{ width: '100px', 'flex-shrink': 0 }}>
                Two
              </Tabs.Tab>
              <Tabs.Indicator data-testid="bubble" />
            </Tabs.List>
          </Tabs.Root>
        </div>
      ));

      const bubble = screen.getByTestId('bubble');
      const activeTab = screen.getAllByRole('tab')[1];

      // The collapsed bounding rects can't be divided by, so the indicator uses
      // the untransformed offsets instead of producing `NaN` positions.
      await waitFor(() => {
        const bubbleComputedStyle = window.getComputedStyle(bubble);
        expectSize(bubbleComputedStyle.getPropertyValue('--active-tab-left'), activeTab.offsetLeft);
      });

      const bubbleComputedStyle = window.getComputedStyle(bubble);
      expectSize(bubbleComputedStyle.getPropertyValue('--active-tab-top'), activeTab.offsetTop);
      expectSize(bubbleComputedStyle.getPropertyValue('--active-tab-width'), 100);
      expect(bubble).not.toHaveAttribute('hidden');
    });

    it('updates position when a new tab is inserted and then resized', async () => {
      const [insertedTabWidth, setInsertedTabWidth] = createSignal<number | null>(null);
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List
            data-testid="tab-list"
            style={{ width: '320px', display: 'flex', overflow: 'hidden' }}
          >
            <Show when={insertedTabWidth() != null}>
              <Tabs.Tab
                data-testid="inserted-tab"
                value={0}
                style={{ width: `${insertedTabWidth()}px`, 'flex-shrink': 0 }}
              >
                Inserted
              </Tabs.Tab>
            </Show>
            <Tabs.Tab value={1} style={{ width: '100px', 'flex-shrink': 0 }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px', 'flex-shrink': 0 }}>
              Two
            </Tabs.Tab>
            <Tabs.Tab value={3} style={{ width: '100px', 'flex-shrink': 0 }}>
              Three
            </Tabs.Tab>
            <Tabs.Indicator data-testid="bubble" />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      });

      setInsertedTabWidth(60);
      flush();

      const insertedTab = screen.getByTestId('inserted-tab');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      });

      insertedTab.setAttribute('style', 'width: 120px; flex-shrink: 0;');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      });
    });

    it('updates all indicators when a different tab resizes', async () => {
      render(() => (
        <Tabs.Root value={2}>
          <Tabs.List
            data-testid="tab-list"
            style={{ width: '300px', display: 'flex', overflow: 'hidden' }}
          >
            <Tabs.Tab data-testid="first-tab" value={1} style={{ width: '100px', 'flex-shrink': 0 }}>
              One
            </Tabs.Tab>
            <Tabs.Tab value={2} style={{ width: '100px', 'flex-shrink': 0 }}>
              Two
            </Tabs.Tab>
            <Tabs.Tab value={3} style={{ width: '100px', 'flex-shrink': 0 }}>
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

      await waitFor(() => {
        expectBubblePositionVariables(bubble1, tabList, activeTab);
      });
      await waitFor(() => {
        expectBubblePositionVariables(bubble2, tabList, activeTab);
      });

      firstTab.setAttribute('style', 'width: 140px; flex-shrink: 0;');

      await waitFor(() => {
        expectBubblePositionVariables(bubble1, tabList, activeTab);
      });
      await waitFor(() => {
        expectBubblePositionVariables(bubble2, tabList, activeTab);
      });
    });

    it('perf: single tab resize does not fan out excessive indicator rerenders', async () => {
      const renderIndicatorSpy = vi.fn();

      // Solid: upstream counts React renders of a `render={<LoggingIndicator />}` element. Here
      // the render function runs once and its attributes update in place, so the count of
      // render-function calls stands in for the render count.
      function loggingIndicator(props: JSX.HTMLAttributes<HTMLSpanElement>) {
        renderIndicatorSpy();
        return <span {...props} />;
      }

      render(() => (
        <Tabs.Root value={50}>
          <Tabs.List
            data-testid="tab-list"
            style={{ width: '1200px', display: 'flex', overflow: 'hidden' }}
          >
            <For each={Array.from({ length: 100 }, (_, i) => i)}>
              {(i) => (
                <Tabs.Tab
                  data-testid={`tab-${i + 1}`}
                  value={i + 1}
                  style={{ width: '120px', 'flex-shrink': 0 }}
                >
                  {i + 1}
                </Tabs.Tab>
              )}
            </For>
            <Tabs.Indicator data-testid="bubble" render={loggingIndicator} />
          </Tabs.List>
        </Tabs.Root>
      ));

      const bubble = screen.getByTestId('bubble');
      const tabList = screen.getByTestId('tab-list');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      });

      const firstTab = screen.getByTestId('tab-1');
      const initialRenderCount = renderIndicatorSpy.mock.calls.length;
      firstTab.setAttribute('style', 'width: 180px; flex-shrink: 0;');

      await waitFor(() => {
        expectBubblePositionVariables(bubble, tabList, screen.getByRole('tab', { selected: true }));
      });

      expect(renderIndicatorSpy.mock.calls.length - initialRenderCount).toBeLessThan(5);
    });
  });

  describe('pre-hydration rendering', () => {
    it('renders the inline pre-hydration script during server-side rendering', async () => {
      const { container } = await renderToString(IndicatorBeforeHydration);

      // eslint-disable-next-line testing-library/no-container -- script elements have no accessible role
      expect(container.querySelector('script')).not.toBe(null);
    });

    it('inlines the script contents during server-side rendering', async () => {
      const { container } = await renderToString(IndicatorBeforeHydration);

      // eslint-disable-next-line testing-library/no-container -- script elements have no accessible role
      const script = container.querySelector('script');
      expect(script).not.toBe(null);
      expect(script?.innerHTML).not.toBe('');
    });

    it('applies the CSP nonce to the pre-hydration script', async () => {
      const { container } = await renderToString(IndicatorBeforeHydration, {
        nonce: 'test-nonce',
      });

      // eslint-disable-next-line testing-library/no-container -- script elements have no accessible role
      expect(container.querySelector('script')).toHaveAttribute('nonce', 'test-nonce');
    });

    it('keeps the script during hydration and removes it afterwards', async () => {
      const { container, hydrate, warnings } = await renderToString(IndicatorBeforeHydration);
      expect(warnings).toEqual([]);

      // eslint-disable-next-line testing-library/no-container -- script elements have no accessible role
      expect(container.querySelector('script')).not.toBe(null);

      hydrate();

      await waitFor(() => {
        // eslint-disable-next-line testing-library/no-container -- script elements have no accessible role
        expect(container.querySelector('script')).toBe(null);
      });
    });
  });

  describe.skipIf(isJSDOM)('pre-hydration script execution', () => {
    let host: HTMLDivElement;

    afterEach(() => {
      host?.remove();
    });

    // Builds the server-emitted markup by hand and executes the real generated
    // script against it, as the browser would before hydration.
    function renderServerMarkup({
      hidden = false,
      activeTabStyle = 'width: 100px; height: 40px;',
    } = {}) {
      host = document.createElement('div');
      if (hidden) {
        host.style.display = 'none';
      }
      host.innerHTML =
        '<div role="tablist" style="width: 300px; height: 40px; position: relative;">' +
        `<button data-active style="${activeTabStyle} padding: 0; border: 0;">One</button>` +
        '<button style="width: 100px; height: 40px; padding: 0; border: 0;">Two</button>' +
        '<span hidden></span>' +
        '</div>';
      document.body.appendChild(host);

      const tabsList = host.querySelector<HTMLElement>('[role="tablist"]')!;
      const activeTab = host.querySelector<HTMLElement>('[data-active]')!;
      const indicator = host.querySelector<HTMLElement>('span')!;

      const scriptElement = document.createElement('script');
      scriptElement.textContent = generatedPrehydrationScript;
      // Appending an inline script executes it synchronously with `document.currentScript` set.
      indicator.after(scriptElement);

      return { tabsList, activeTab, indicator };
    }

    it('positions the indicator once a hidden streamed segment becomes visible', async () => {
      const { activeTab, indicator } = renderServerMarkup({ hidden: true });

      expect(indicator).toHaveAttribute('hidden');
      host.style.display = '';

      await waitFor(() => {
        expect(indicator).not.toHaveAttribute('hidden');
      });
      expect(getComputedStyle(indicator).getPropertyValue('--active-tab-width')).toBe(
        `${activeTab.offsetWidth}px`,
      );
    });

    it('does not resurrect the indicator when the captured tab is no longer active', async () => {
      const { activeTab, indicator } = renderServerMarkup({ hidden: true });

      // Simulate hydration switching to a value with no matching tab.
      activeTab.removeAttribute('data-active');
      host.style.display = '';

      // Give the ResizeObserver a chance to deliver after the reveal.
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(indicator).toHaveAttribute('hidden');
    });

    it('stops once hydration has revealed the indicator', async () => {
      const { tabsList, indicator } = renderServerMarkup({ hidden: true });

      // Simulate hydration taking ownership before the observer delivers:
      // Solid reveals the indicator and writes its own position variables.
      indicator.removeAttribute('hidden');
      indicator.style.setProperty('--active-tab-width', '55px');
      host.style.display = '';

      // Give the ResizeObserver a chance to deliver after the reveal.
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(getComputedStyle(indicator).getPropertyValue('--active-tab-width')).toBe('55px');

      // The observer must have disconnected, so later resizes change nothing.
      tabsList.style.width = '500px';
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(getComputedStyle(indicator).getPropertyValue('--active-tab-width')).toBe('55px');
    });

    it('keeps observing until the active tab is fully measurable', async () => {
      // The tab has width but no height yet (e.g. styles or images still loading).
      const { activeTab, indicator } = renderServerMarkup({
        activeTabStyle: 'width: 100px; height: 0; overflow: hidden;',
      });

      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      expect(indicator).toHaveAttribute('hidden');

      activeTab.style.height = '40px';

      await waitFor(() => {
        expect(indicator).not.toHaveAttribute('hidden');
      });
    });
  });
});
