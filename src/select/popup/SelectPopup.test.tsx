// Port of packages/react/src/select/popup/SelectPopup.test.tsx
// `popupFocusConformanceTests` (shared suite in `test/`) runs at the end of the top-level describe.
// Dropped:
// - The `skipIf(isJSDOM)` cases that need real layout: browser zoom, ltr/rtl inline alignment,
//   reopen alignment, the `rtl alignment` describe, anchor-width seeding, and the controlled
//   `open` exit-animation and `tabbing during the exit animation` describes (CSS animations).
// Kept in jsdom although upstream skips it there: the `aligned popup scroll resizing` describe.
// Its viewport and element geometry is fully stubbed, so it runs unchanged here.
// Solid-only tests (marked) cover the `alignItemWithTrigger` fallback near the viewport edges or
// below the min height, and that opening the popup and focusing the selected item never scrolls
// the page.
import { expect, describe, it, afterEach, beforeEach, vi } from 'vitest';
import { Errored } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Select } from '..';
import { Toolbar } from '../../toolbar';
import { flushMicrotasks, focus, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { popupFocusConformanceTests } from '../../../test/popupFocusConformanceTests';

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

describe('<Select.Popup />', () => {
  describeConformance((props) => <Select.Popup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Portal>
            <Select.Positioner>{node()}</Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('throws a descriptive error when rendered outside <Select.Positioner>', () => {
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
          <Select.Root open>
            <Select.Popup />
          </Select.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'SelectPositionerContext is missing. SelectPositioner parts must be placed within <Select.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('keeps arrow keys inside the popup when the trigger lives in a toolbar', async () => {
    const onToolbarKeyDown = vi.fn();
    const user = setupUser();
    render(() => (
      <Toolbar.Root onKeyDown={onToolbarKeyDown}>
        <Select.Root defaultValue="a">
          <Toolbar.Button
            render={(props: Record<string, any>) => (
              <Select.Trigger {...props} data-testid="trigger" />
            )}
          >
            <Select.Value />
          </Toolbar.Button>
          {/* Rendered inline rather than portaled, so the popup sits inside the toolbar's own
              DOM subtree and its composite key handling actually sees these events. */}
          <Select.Positioner>
            <Select.Popup>
              <Select.Item value="a">a</Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Root>
        <Toolbar.Button data-testid="next">Next</Toolbar.Button>
      </Toolbar.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    await focus(trigger);

    // Opening with the keyboard moves focus onto the selected item inside the popup.
    await user.keyboard('{Enter}');
    await screen.findByRole('listbox');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'a' })).toHaveFocus();
    });

    // Enter isn't a composite key, so opening legitimately reaches the toolbar.
    onToolbarKeyDown.mockClear();

    // A horizontal toolbar navigates with ArrowRight. While the select popup owns focus that key
    // belongs to the popup, so it must not bubble out and move focus off the toolbar button.
    await user.keyboard('{ArrowRight}');

    expect(onToolbarKeyDown).not.toHaveBeenCalled();
    expect(screen.getByTestId('next')).not.toHaveFocus();
  });

  it('moves focus into the items when the boundary item is already highlighted', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root defaultValue="a">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <button type="button">Select all</button>
              <Select.List>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
                <Select.Item value="c">c</Select.Item>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    await focus(screen.getByTestId('trigger'));
    await user.keyboard('[Enter]');

    const a = await screen.findByRole('option', { name: 'a' });
    await waitFor(() => expect(a).toHaveAttribute('data-highlighted'));
    await focus(screen.getByRole('button', { name: 'Select all' }));
    expect(a).toHaveAttribute('data-highlighted');

    await user.keyboard('[ArrowDown]');
    await waitFor(() => expect(a).toHaveFocus());

    await user.keyboard('[ArrowDown]');
    await waitFor(() => expect(screen.getByRole('option', { name: 'b' })).toHaveFocus());
  });

  it('has aria attributes when no Select.List is present', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root multiple>
        <Select.Trigger>Trigger</Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup data-testid="popup">Popup</Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByRole('combobox');

    expect(trigger).not.toHaveAttribute('aria-controls');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);

    const popup = await screen.findByTestId('popup');
    const listbox = await screen.findByRole('listbox');

    expect(popup).toBe(listbox);
    expect(popup.id).not.toBe('');
    expect(popup).toHaveAttribute('aria-multiselectable', 'true');
    expect(trigger).toHaveAttribute('aria-controls', popup.id);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
  });

  it('places aria attributes on Select.List instead if it is present', async () => {
    const user = setupUser();
    render(() => (
      <Select.Root multiple>
        <Select.Trigger>Trigger</Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup data-testid="popup">
              <Select.List data-testid="list">
                <Select.Item value="1">Item 1</Select.Item>
                <Select.Item value="2">Item 2</Select.Item>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByRole('combobox');

    expect(trigger).not.toHaveAttribute('aria-controls');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');

    await user.click(trigger);

    const popup = await screen.findByTestId('popup');
    const list = await screen.findByTestId('list');
    const listbox = await screen.findByRole('listbox');

    expect(list).toBe(listbox);
    expect(list).toHaveAttribute('aria-multiselectable');
    expect(popup).toHaveAttribute('role', 'presentation');
    expect(popup).not.toHaveAttribute('aria-multiselectable');
    expect(list.id).not.toBe('');
    expect(trigger).toHaveAttribute('aria-controls', list.id);
    expect(trigger).not.toHaveAttribute('aria-controls', popup.id);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
  });

  it('restores transform-related inline styles after measurement', async () => {
    let popupElement: HTMLElement | null = null;

    render(() => (
      <Select.Root open>
        <Select.Trigger>Trigger</Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup
              ref={(node: HTMLDivElement) => {
                if (node) {
                  node.style.setProperty('transform', 'translateX(10px)');
                  node.style.setProperty('scale', '0.8');
                  node.style.setProperty('translate', '1px 2px');
                }
                popupElement = node;
              }}
            >
              <Select.Item value="1">
                <Select.ItemText>Item 1</Select.ItemText>
              </Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    await new Promise<void>(queueMicrotask);
    await flushMicrotasks();

    expect(popupElement).not.toBe(null);
    expect(popupElement!.style.getPropertyValue('transform')).toBe('translateX(10px)');
    expect(popupElement!.style.getPropertyValue('scale')).toBe('0.8');
    expect(popupElement!.style.getPropertyValue('translate')).toBe('1px 2px');
  });

  it('does not resize the positioner when the list scrolls before the popup is placed', async () => {
    render(() => (
      <Select.Root defaultValue="a">
        <Select.Trigger data-testid="trigger">
          <Select.Value />
        </Select.Trigger>
        <Select.Positioner data-testid="positioner">
          <Select.Popup>
            <Select.ScrollUpArrow keepMounted data-testid="up-arrow" />
            <Select.List
              data-testid="list"
              ref={(node: HTMLDivElement) => {
                if (!node) {
                  return;
                }

                Object.defineProperty(node, 'scrollTop', { value: 100, configurable: true });
                Object.defineProperty(node, 'scrollHeight', { value: 400, configurable: true });
                Object.defineProperty(node, 'clientHeight', { value: 200, configurable: true });
              }}
            >
              <Select.Item value="a">a</Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Root>
    ));
    await flushMicrotasks();

    const positioner = screen.getByTestId('positioner');
    const geometryBefore = {
      height: positioner.style.height,
      top: positioner.style.top,
      bottom: positioner.style.bottom,
    };

    // A closed popup has never been measured, so a stray scroll must neither rewrite the
    // positioner geometry nor light up the scroll arrows.
    fireEvent.scroll(screen.getByTestId('list'));

    expect({
      height: positioner.style.height,
      top: positioner.style.top,
      bottom: positioner.style.bottom,
    }).toEqual(geometryBefore);
    expect(screen.getByTestId('up-arrow')).not.toHaveAttribute('data-visible');
  });

  describe('aligned popup scroll resizing', () => {
    const docEl = document.documentElement;
    const restores: Array<() => void> = [];

    function stubProperty(target: object, property: string, value: unknown) {
      const descriptor = Object.getOwnPropertyDescriptor(target, property);
      Object.defineProperty(target, property, { value, configurable: true });
      restores.push(() => {
        if (descriptor) {
          Object.defineProperty(target, property, descriptor);
        } else {
          delete (target as Record<string, unknown>)[property];
        }
      });
    }

    function stubRect(node: HTMLElement, left: number, top: number, width: number, height: number) {
      stubProperty(node, 'getBoundingClientRect', () => ({
        x: left,
        y: top,
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        toJSON: () => ({}),
      }));
      // Floating UI derives the element scale by comparing the rect against the offset box, so
      // both have to agree or the stubbed geometry reads back as if the page were zoomed.
      stubProperty(node, 'offsetWidth', width);
      stubProperty(node, 'offsetHeight', height);
    }

    afterEach(() => {
      while (restores.length > 0) {
        restores.pop()!();
      }
    });

    /**
     * Renders an item-aligned select whose viewport and element geometry are fully stubbed, so
     * the height-on-scroll behavior is reproducible instead of depending on the runner's window.
     */
    async function renderAligned(options: {
      viewportHeight: number;
      triggerTop: number;
      positionerHeight: number;
      listScrollHeight: number;
      listClientHeight: number;
      /** Vertical distance from the positioner top to the selected item's text. */
      selectedTextTop?: number;
      popupMaxHeight?: string;
      /** Use uncontrolled open state so the component can close itself. */
      uncontrolledOpen?: boolean;
      /** Solid-only: skip waiting for the aligned placement (for the fallback tests). */
      expectAligned?: boolean;
    }) {
      const {
        viewportHeight,
        triggerTop,
        positionerHeight,
        listScrollHeight,
        listClientHeight,
        selectedTextTop,
        popupMaxHeight = 'none',
        uncontrolledOpen = false,
        expectAligned = true,
      } = options;

      stubProperty(docEl, 'clientHeight', viewportHeight);
      stubProperty(docEl, 'clientWidth', 400);

      let listScrollTop = 0;

      render(() => (
        <Select.Root
          open={uncontrolledOpen ? undefined : true}
          defaultOpen={uncontrolledOpen}
          defaultValue="selected"
        >
          <Select.Trigger
            data-testid="trigger"
            ref={(node: HTMLButtonElement) => {
              if (node) {
                stubRect(node, 10, triggerTop, 80, 30);
              }
            }}
          >
            <Select.Value
              data-testid="value"
              ref={(node: HTMLSpanElement) => {
                if (node) {
                  stubRect(node, 10, triggerTop, 60, 30);
                }
              }}
            />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              data-testid="positioner"
              ref={(node: HTMLDivElement) => {
                if (node) {
                  stubRect(node, 10, 0, 108, positionerHeight);
                }
              }}
            >
              <Select.Popup data-testid="popup" style={{ 'max-height': popupMaxHeight }}>
                <Select.List
                  data-testid="list"
                  ref={(node: HTMLDivElement) => {
                    if (!node) {
                      return;
                    }

                    Object.defineProperty(node, 'scrollTop', {
                      configurable: true,
                      get: () => listScrollTop,
                      set: (value: number) => {
                        listScrollTop = value;
                      },
                    });
                    stubProperty(node, 'scrollHeight', listScrollHeight);
                    stubProperty(node, 'clientHeight', listClientHeight);
                  }}
                >
                  <Select.Item value="selected">
                    <Select.ItemText
                      data-testid="selected-text"
                      ref={(node: HTMLDivElement) => {
                        if (node && selectedTextTop != null) {
                          stubRect(node, 10, selectedTextTop, 80, 30);
                        }
                      }}
                    >
                      Selected
                    </Select.ItemText>
                  </Select.Item>
                  <Select.Item value="other">
                    <Select.ItemText>Other</Select.ItemText>
                  </Select.Item>
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const positioner = screen.getByTestId('positioner');
      const list = screen.getByTestId('list');

      if (expectAligned) {
        await waitFor(() => {
          expect(positioner).toHaveAttribute('data-side', 'none');
        });
      }

      return {
        positioner,
        list,
        getListScrollTop: () => listScrollTop,
        setListScrollTop: (value: number) => {
          listScrollTop = value;
        },
      };
    }

    it('anchors the popup to the viewport bottom when the selection sits near the list top', async () => {
      const { positioner } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });
      expect(positioner.style.top).toBe('');
    });

    it('grows a bottom-anchored popup as the list is scrolled and re-pins it to the top', async () => {
      const { positioner, list, getListScrollTop, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      setListScrollTop(100);
      fireEvent.scroll(list);

      // The scrolled distance is converted into extra popup height, and the list snaps back so
      // the newly revealed rows appear by growing rather than by scrolling.
      await waitFor(() => {
        expect(positioner.style.height).toBe('300px');
      });
      expect(getListScrollTop()).toBe(0);
    });

    it('consumes a sub-pixel overscroll into the popup height', async () => {
      const { positioner, list, getListScrollTop, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      setListScrollTop(0.5);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe('200.5px');
      });
      expect(getListScrollTop()).toBe(0);
    });

    it('leaves the popup height alone when the list is already at the anchored edge', async () => {
      const { positioner, list, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      const heightBefore = positioner.style.height;

      setListScrollTop(0);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe(heightBefore);
      });
    });

    it('grows a top-anchored popup upward and keeps the list pinned to the bottom', async () => {
      const { positioner, list, getListScrollTop, setListScrollTop } = await renderAligned({
        viewportHeight: 400,
        triggerTop: 200,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 300,
        selectedTextTop: 300,
      });

      await waitFor(() => {
        expect(positioner.style.top).toBe('0px');
      });
      expect(positioner.style.bottom).toBe('');

      setListScrollTop(0);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe('300px');
      });
      expect(getListScrollTop()).toBe(100);
    });

    it('stops growing a top-anchored popup once it fills the available height', async () => {
      const { positioner, list, setListScrollTop } = await renderAligned({
        viewportHeight: 400,
        triggerTop: 200,
        positionerHeight: 300,
        listScrollHeight: 400,
        listClientHeight: 300,
        selectedTextTop: 300,
      });

      await waitFor(() => {
        expect(positioner.style.top).toBe('0px');
      });

      setListScrollTop(0);
      fireEvent.scroll(list);

      // 300px of popup plus 100px of remaining scroll saturates the 380px of available height,
      // so it clamps instead of overshooting the viewport.
      await waitFor(() => {
        expect(positioner.style.height).toBe('380px');
      });

      // Once saturated, further scrolling must not keep resizing.
      setListScrollTop(50);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe('380px');
      });
    });

    it('pins a top-anchored popup that already fills the viewport to the end of the list', async () => {
      const { positioner, list, getListScrollTop, setListScrollTop } = await renderAligned({
        viewportHeight: 400,
        triggerTop: 200,
        positionerHeight: 380,
        listScrollHeight: 400,
        listClientHeight: 300,
        selectedTextTop: 300,
      });

      // A popup at least as tall as the usable viewport is flush with its top edge.
      await waitFor(() => {
        expect(positioner.style.top).toBe('0px');
      });

      const heightBefore = positioner.style.height;

      setListScrollTop(100);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(getListScrollTop()).toBe(100);
      });
      expect(positioner.style.height).toBe(heightBefore);

      // Having reached its maximum, the popup stops taking over scrolling entirely: a later
      // sub-pixel scroll is left to the list instead of being snapped back to the edge.
      setListScrollTop(99.5);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe(heightBefore);
      });
      expect(getListScrollTop()).toBe(99.5);
    });

    it('stops resizing once a max-height constrained popup is fully grown', async () => {
      const { positioner, list, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
        popupMaxHeight: '100px',
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      const heightBefore = positioner.style.height;

      setListScrollTop(100);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe(heightBefore);
      });
    });

    it('treats a zero max-height as unconstrained rather than collapsing the popup', async () => {
      const { positioner, list, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
        popupMaxHeight: '0px',
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      setListScrollTop(100);
      fireEvent.scroll(list);

      // `max-height: 0` is treated as unset, matching the margin/min-height fallbacks, so the
      // popup still grows by the scrolled distance instead of clamping to nothing.
      await waitFor(() => {
        expect(positioner.style.height).toBe('300px');
      });
    });

    it('centers the transform origin when the positioner has no measurable height', async () => {
      const { positioner } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 0,
        listScrollHeight: 400,
        listClientHeight: 200,
        selectedTextTop: 100,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      expect(screen.getByTestId('popup').style.getPropertyValue('--transform-origin')).toBe(
        '50% 50%',
      );
    });

    it('never applies a non-positive height when the viewport collapses below the margins', async () => {
      const { positioner, list, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      const heightBefore = positioner.style.height;

      // The viewport shrinks to less than the popup's own margins after placement.
      stubProperty(docEl, 'clientHeight', 20);

      setListScrollTop(100);
      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe(heightBefore);
      });
    });

    it('ignores a pinch-zoomed visual viewport outside WebKit', async () => {
      const { visualViewport } = window;
      if (visualViewport) {
        stubProperty(visualViewport, 'scale', 1.5);
      }

      const { positioner } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      // Only WebKit mispositions pinch-zoomed popups, so other engines keep item alignment.
      await waitFor(() => {
        expect(positioner).toHaveAttribute('data-side', 'none');
      });
    });

    it('ignores scroll events bubbling to the popup while a Select.List owns scrolling', async () => {
      const { positioner, list, setListScrollTop } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      const heightBefore = positioner.style.height;

      // Give the popup its own (different) scroll geometry so handling it would be detectable.
      const popup = screen.getByTestId('popup');
      Object.defineProperty(popup, 'scrollTop', { value: 50, configurable: true });
      Object.defineProperty(popup, 'scrollHeight', { value: 400, configurable: true });
      Object.defineProperty(popup, 'clientHeight', { value: 200, configurable: true });

      setListScrollTop(100);
      // The list, not the popup, is the scroll container here. Handling the bubbled event on the
      // popup as well would resize using the wrong element's offsets.
      fireEvent.scroll(popup);

      await waitFor(() => {
        expect(positioner.style.height).toBe(heightBefore);
      });

      fireEvent.scroll(list);

      await waitFor(() => {
        expect(positioner.style.height).toBe('300px');
      });
    });

    it('grows the popup when it is itself the scroll container', async () => {
      stubProperty(docEl, 'clientHeight', 720);
      stubProperty(docEl, 'clientWidth', 400);

      let popupScrollTop = 0;

      render(() => (
        <Select.Root open defaultValue="selected">
          <Select.Trigger
            data-testid="trigger"
            ref={(node: HTMLButtonElement) => {
              if (node) {
                stubRect(node, 10, 300, 80, 30);
              }
            }}
          >
            <Select.Value
              ref={(node: HTMLSpanElement) => {
                if (node) {
                  stubRect(node, 10, 300, 60, 30);
                }
              }}
            />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner
              data-testid="positioner"
              ref={(node: HTMLDivElement) => {
                if (node) {
                  stubRect(node, 10, 0, 108, 200);
                }
              }}
            >
              <Select.Popup
                data-testid="popup"
                style={{ 'max-height': 'none' }}
                ref={(node: HTMLDivElement) => {
                  if (!node) {
                    return;
                  }

                  Object.defineProperty(node, 'scrollTop', {
                    configurable: true,
                    get: () => popupScrollTop,
                    set: (value: number) => {
                      popupScrollTop = value;
                    },
                  });
                  stubProperty(node, 'scrollHeight', 400);
                  stubProperty(node, 'clientHeight', 200);
                }}
              >
                <Select.Item value="selected">
                  <Select.ItemText>Selected</Select.ItemText>
                </Select.Item>
                <Select.Item value="other">
                  <Select.ItemText>Other</Select.ItemText>
                </Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const positioner = screen.getByTestId('positioner');
      const popup = screen.getByTestId('popup');

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      popupScrollTop = 100;
      fireEvent.scroll(popup);

      await waitFor(() => {
        expect(positioner.style.height).toBe('300px');
      });
      expect(popupScrollTop).toBe(0);
    });

    it('closes the aligned popup when the window is resized', async () => {
      const { positioner } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
        uncontrolledOpen: true,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });

      // The aligned geometry is measured once, so a resize invalidates it entirely.
      fireEvent(window, new UIEvent('resize'));

      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });
    });

    // Solid-only test
    it.each([
      { name: 'the trigger is near the viewport top', triggerTop: 5 },
      { name: 'the trigger is near the viewport bottom', triggerTop: 690 },
      // 700px of usable viewport leaves 60px beneath a trigger at 650px: below the 100px min height.
      { name: 'the min height is not met', triggerTop: 650 },
    ])('falls back to positioning against the trigger when $name', async ({ triggerTop }) => {
      const { positioner } = await renderAligned({
        viewportHeight: 720,
        triggerTop,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
        expectAligned: false,
      });

      await waitFor(() => {
        expect(positioner).not.toHaveAttribute('data-side', 'none');
      });
      expect(positioner).toHaveAttribute('data-side');
      // The aligned geometry is cleared, so Floating UI's coordinates apply.
      expect(positioner.style.bottom).toBe('');
      expect(positioner.style.height).toBe('');
      expect(screen.getByTestId('popup')).not.toHaveStyle({ height: '100%' });
    });

    // Solid-only test
    it('keeps aligning with the trigger when there is room around it', async () => {
      const { positioner } = await renderAligned({
        viewportHeight: 720,
        triggerTop: 300,
        positionerHeight: 200,
        listScrollHeight: 400,
        listClientHeight: 200,
      });

      await waitFor(() => {
        expect(positioner.style.bottom).toBe('0px');
      });
      expect(positioner).toHaveAttribute('data-side', 'none');
      expect(positioner.style.marginTop).toBe('10px');
      expect(positioner.style.marginBottom).toBe('10px');
    });
  });

  it('passes the keyboard close type of an item press to a finalFocus function', async () => {
    const finalFocus = vi.fn(() => true);
    const user = setupUser();

    render(() => (
      <Select.Root>
        <Select.Trigger data-testid="trigger">Open</Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup finalFocus={finalFocus}>
              <Select.Item value="a">a</Select.Item>
              <Select.Item value="b">b</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    const trigger = screen.getByTestId('trigger');
    await focus(trigger);
    await user.keyboard('{ArrowDown}');
    await screen.findByRole('listbox');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'a' })).toHaveFocus();
    });
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
    expect(finalFocus).toHaveBeenLastCalledWith('keyboard');
  });

  // Solid-only test
  describe('page scroll on open', () => {
    let scrollToSpy: ReturnType<typeof vi.fn>;
    let scrollIntoViewSpy: ReturnType<typeof vi.fn>;
    let focusSpy: { mock: { contexts: unknown[]; calls: any[][] }; mockClear(): void; mockRestore(): void };
    const originalScrollTo = window.scrollTo;
    const originalScrollIntoView = Element.prototype.scrollIntoView;

    beforeEach(() => {
      scrollToSpy = vi.fn();
      scrollIntoViewSpy = vi.fn();
      window.scrollTo = scrollToSpy as any;
      Element.prototype.scrollIntoView = scrollIntoViewSpy as any;
      focusSpy = vi.spyOn(HTMLElement.prototype, 'focus');
    });

    afterEach(() => {
      window.scrollTo = originalScrollTo;
      Element.prototype.scrollIntoView = originalScrollIntoView;
      focusSpy.mockRestore();
    });

    function ScrollSelect() {
      return (
        <Select.Root defaultValue="c">
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup data-testid="popup">
                {['a', 'b', 'c', 'd'].map((value) => (
                  <Select.Item value={value}>
                    <Select.ItemText>{value}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      );
    }

    function expectNoPageScroll(scrollBefore: { x: number; y: number }) {
      expect(scrollToSpy).not.toHaveBeenCalled();
      expect(scrollIntoViewSpy).not.toHaveBeenCalled();
      expect({ x: window.scrollX, y: window.scrollY }).toEqual(scrollBefore);
      expect(document.documentElement.scrollTop).toBe(0);
    }

    it('does not scroll the page when the keyboard opens the popup and focuses the selected item', async () => {
      const user = setupUser();
      render(() => <ScrollSelect />);
      const scrollBefore = { x: window.scrollX, y: window.scrollY };

      await focus(screen.getByTestId('trigger'));
      focusSpy.mockClear();
      await user.keyboard('{Enter}');

      const selected = await screen.findByRole('option', { name: 'c' });
      await waitFor(() => expect(selected).toHaveFocus());
      await wait(50);
      await flushMicrotasks();

      // Focus lands on the selected item through `FloatingFocusManager`'s initial focus, which
      // (as upstream) passes `preventScroll` only when it focuses the popup itself. The item sits
      // inside the fixed, scroll-locked positioner, so no page-level scrolling may follow.
      const itemFocusCalls = focusSpy.mock.contexts.filter((element: unknown) => element === selected);
      expect(itemFocusCalls.length).toBeGreaterThan(0);
      expectNoPageScroll(scrollBefore);
    });

    it('does not scroll the page when a click opens the popup', async () => {
      const user = setupUser();
      render(() => <ScrollSelect />);
      const scrollBefore = { x: window.scrollX, y: window.scrollY };

      focusSpy.mockClear();
      await user.click(screen.getByTestId('trigger'));
      await screen.findByRole('listbox');
      await flushMicrotasks();

      const popup = screen.getByTestId('popup');
      const options = screen.getAllByRole('option');
      // Every focus moved into the popup (the popup itself or an item) must not scroll.
      focusSpy.mock.contexts.forEach((element: unknown, index: number) => {
        if (element === popup || options.includes(element as HTMLElement)) {
          expect(focusSpy.mock.calls[index][0]).toMatchObject({ preventScroll: true });
        }
      });
      expectNoPageScroll(scrollBefore);
    });
  });

  describe('data-instant', () => {
    // Records the `instant` state the popup renders with as it closes.
    let closingInstants: Array<string | undefined> = [];
    function recordClosingInstant(state: Select.Popup.State) {
      if (!state.open) {
        closingInstants.push(state.instant);
      }
      return undefined;
    }

    function TestSelect() {
      return (
        <Select.Root>
          <Select.Trigger data-testid="trigger">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner data-testid="positioner" alignItemWithTrigger={false}>
              <Select.Popup data-testid="popup" class={recordClosingInstant}>
                <Select.Item value="a">a</Select.Item>
                <Select.Item value="b">b</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      );
    }

    async function openWithMouse(user: ReturnType<typeof setupUser>) {
      await user.click(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveFocus();
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-instant');
    }

    it('is "dismiss" when Escape closes the popup', async () => {
      const user = setupUser();
      render(() => <TestSelect />);
      await openWithMouse(user);

      closingInstants = [];
      await user.keyboard('{Escape}');

      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      expect(closingInstants[0]).toBe('dismiss');
    });

    it('is "click" on the popup and the positioner when a keyboard press on the trigger opens the popup', async () => {
      const user = setupUser();
      render(() => <TestSelect />);

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{Enter}');

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'click');
      expect(screen.getByTestId('positioner')).toHaveAttribute('data-instant', 'click');
    });

    it('is "click" on the popup and the positioner when an arrow key opens the popup', async () => {
      const user = setupUser();
      render(() => <TestSelect />);

      await focus(screen.getByTestId('trigger'));
      await user.keyboard('{ArrowDown}');

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'click');
      expect(screen.getByTestId('positioner')).toHaveAttribute('data-instant', 'click');
    });

    it('is "click" when a keyboard press on an item closes the popup', async () => {
      const user = setupUser();
      render(() => <TestSelect />);
      await openWithMouse(user);
      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(screen.getByRole('option', { name: 'a' })).toHaveFocus();
      });

      closingInstants = [];
      await user.keyboard('{Enter}');

      expect(screen.getByTestId('trigger')).toHaveTextContent('a');
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      expect(closingInstants[0]).toBe('click');
    });

    it('is absent when a mouse press on an item closes the popup', async () => {
      const user = setupUser();
      render(() => <TestSelect />);
      await openWithMouse(user);

      closingInstants = [];
      await user.click(screen.getByRole('option', { name: 'a' }));

      expect(screen.getByTestId('trigger')).toHaveTextContent('a');
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      expect(closingInstants).not.toHaveLength(0);
      expect(closingInstants[0]).toBe(undefined);
    });

    it('is absent when a drag from the trigger releases on an item', async () => {
      render(() => <TestSelect />);

      fireEvent.mouseDown(screen.getByTestId('trigger'));
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });

      const option = screen.getByRole('option', { name: 'a' });
      fireEvent.pointerEnter(option, { pointerType: 'mouse' });
      for (let i = 0; i < 4; i += 1) {
        fireEvent.pointerMove(option, { pointerType: 'mouse', buttons: 1, movementY: 2 });
      }
      await wait(100);
      await flushMicrotasks();
      closingInstants = [];
      fireEvent.mouseUp(option);

      await waitFor(() => {
        expect(screen.getByTestId('trigger')).toHaveTextContent('a');
      });
      // Solid: the popup remounts (kept mounted, hidden) once the trigger's deferred
      // `forceMounted` timer fires after focus returns, so wait for it.
      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      });
      expect(closingInstants).not.toHaveLength(0);
      expect(closingInstants[0]).toBe(undefined);
    });

    it('is removed when a controlled `open` reopens the popup after a dismissal', async () => {
      function ControlledSelect() {
        const [open, setOpen] = signal(false);
        return (
          <>
            <button onClick={() => setOpen(true)}>Open externally</button>
            <Select.Root open={open()} onOpenChange={(next) => setOpen(next)}>
              <Select.Trigger data-testid="trigger">
                <Select.Value />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner alignItemWithTrigger={false}>
                  <Select.Popup data-testid="popup">
                    <Select.Item value="a">a</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </>
        );
      }
      const user = setupUser();
      render(() => <ControlledSelect />);
      await openWithMouse(user);
      await user.keyboard('{Escape}');
      // jest-dom has no `toBeInaccessible`: the hidden popup leaves the accessibility tree.
      await waitFor(() => {
        expect(screen.queryByRole('listbox')).toBe(null);
      });

      await user.click(screen.getByRole('button', { name: 'Open externally' }));
      flush();

      expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-instant');
    });
  });
  popupFocusConformanceTests({
    initialFocus: false,
    restoreFocus: 'tabbable',
    triggerRole: 'combobox',
    alwaysMounted: true,
    createComponent: (props) => (
      <Select.Root open={props.open} onOpenChange={(open) => props.onOpenChange?.(open)}>
        <Select.Trigger>Open</Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup data-testid={props['data-testid']} finalFocus={props.finalFocus}>
              {props.children}
              <Select.Item value="close">Close</Select.Item>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ),
  });
});
