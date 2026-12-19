// Port of packages/react/test/popupListConformanceTests.tsx
// (with `waitSingleFrame` / `wait` from packages/react/test/wait.ts inlined)
//
// Solid deviations:
// - No `render` option: cases render with `test-utils`' synchronous `render(() => ...)`, and
//   `renderList` returns its own `userEvent.setup()` instance as `user`. Its methods flush Solid's
//   queue after they resolve (upstream's `user` is wrapped in `act`). `act(fn)` becomes
//   `fn(); flush()`.
// - `createComponent` receives Solid styles (`JSX.CSSProperties`: kebab-case, explicit units) and
//   an `onItemClick` that gets the native `MouseEvent`.
// - jsdom has no layout. Upstream's `skipIf(isJSDOM)` scroll cases run here on a stubbed list
//   layout (`stubListLayout`): the scroller is 100px tall, each item 30px, item rects follow the
//   scroller's `scrollTop`, and `scrollTop`/`scrollTo` keep their value. The suite owns that
//   geometry (as upstream does through the styles it passes), so the stub is exact for it.
// - 'keeps the keyboard highlight while the list scrolls under a resting pointer' uses
//   `vitest/browser` real input upstream. Here the browser's boundary events for a pointer that
//   rests while items move under it (`pointerleave`/`mouseleave` on the old item and
//   `pointerenter`/`mouseenter`/`mouseover` on the new one, no `mousemove`) are fired by hand.
// - Dropped: 'closes on a real outside click that the page underneath does not receive / that
//   reaches the page underneath'. It clicks with `vitest/browser` at the outside button's
//   position, so the browser's hit testing decides whether a modal backdrop receives the press.
//   jsdom has no hit testing; the outside-press behaviour itself is covered by 'closes on an
//   outside press without committing'.
// - 'clears the highlight when the pointer leaves an item to outside the document': upstream fires
//   `relatedTarget: null`, which React reports as `window`. Solid handlers read the native event,
//   so the native `null` is what they see.
import { expect, vi, describe, it } from 'vitest';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Dialog } from '../src/dialog';

const ITEMS = Array.from({ length: 12 }, (_, index) => `Item ${index}`);
const ITEM_HEIGHT = 30;
const SCROLLER_HEIGHT = 100;

type User = ReturnType<typeof userEvent.setup>;
type RenderedElement = JSX.Element;

/** Waits for the specified number of milliseconds. */
async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Waits for a single animation frame. */
async function waitSingleFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

/**
 * Solid: `userEvent.setup()` whose methods flush Solid's queue after they resolve, standing in for
 * the `act` wrapping of upstream's `render(...).user`.
 */
function setupUser(): User {
  const user = userEvent.setup();
  return new Proxy(user, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== 'function') {
        return value;
      }
      return async (...args: unknown[]) => {
        const result = await value.apply(target, args);
        flush();
        return result;
      };
    },
  });
}

/**
 * Solid-only: jsdom has no layout. Lays the suite's list out the way its styles do in a browser:
 * the scroller is `SCROLLER_HEIGHT` tall at the top of the viewport and each item is `ITEM_HEIGHT`
 * tall, stacked from the scroller's top and shifted by its `scrollTop`.
 */
function stubListLayout(itemRole: string) {
  const scrollTops = new WeakMap<Element, number>();
  const prototype = HTMLElement.prototype;
  const descriptors = {
    scrollTop: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!,
    scrollHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!,
    clientHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!,
    offsetHeight: Object.getOwnPropertyDescriptor(prototype, 'offsetHeight')!,
    offsetTop: Object.getOwnPropertyDescriptor(prototype, 'offsetTop')!,
    getBoundingClientRect: Object.getOwnPropertyDescriptor(
      Element.prototype,
      'getBoundingClientRect',
    )!,
    scrollTo: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo'),
  };

  const isScroller = (element: Element) => element.getAttribute('data-testid') === 'scroller';
  const getScroller = (element: Element) =>
    element.parentElement?.closest<HTMLElement>('[data-testid="scroller"]') ?? null;
  const getItems = (scroller: Element) =>
    Array.from(scroller.querySelectorAll<HTMLElement>(`[role="${itemRole}"]`));
  const getMaxScrollTop = (scroller: Element) =>
    Math.max(0, getItems(scroller).length * ITEM_HEIGHT - SCROLLER_HEIGHT);
  const getScrollTop = (scroller: Element) => scrollTops.get(scroller) ?? 0;
  const setScrollTop = (scroller: Element, value: number) => {
    const next = Math.min(Math.max(0, Math.round(value)), getMaxScrollTop(scroller));
    if (next !== getScrollTop(scroller)) {
      scrollTops.set(scroller, next);
      scroller.dispatchEvent(new Event('scroll'));
    }
  };
  /** The item's top relative to the scroller's content, or null when it isn't a list item. */
  const getItemOffset = (element: Element) => {
    const scroller = getScroller(element);
    if (!scroller || element.getAttribute('role') !== itemRole) {
      return null;
    }
    return { scroller, offset: getItems(scroller).indexOf(element as HTMLElement) * ITEM_HEIGHT };
  };
  const rect = (top: number, height: number) =>
    DOMRect.fromRect({ x: 0, y: top, width: 200, height });

  Object.defineProperties(Element.prototype, {
    scrollTop: {
      configurable: true,
      get(this: Element) {
        return isScroller(this) ? getScrollTop(this) : descriptors.scrollTop.get!.call(this);
      },
      set(this: Element, value: number) {
        if (isScroller(this)) {
          setScrollTop(this, value);
        } else {
          descriptors.scrollTop.set!.call(this, value);
        }
      },
    },
    scrollHeight: {
      configurable: true,
      get(this: Element) {
        return isScroller(this)
          ? Math.max(SCROLLER_HEIGHT, getItems(this).length * ITEM_HEIGHT)
          : descriptors.scrollHeight.get!.call(this);
      },
    },
    clientHeight: {
      configurable: true,
      get(this: Element) {
        if (isScroller(this)) {
          return SCROLLER_HEIGHT;
        }
        return getItemOffset(this) ? ITEM_HEIGHT : descriptors.clientHeight.get!.call(this);
      },
    },
    scrollTo: {
      configurable: true,
      writable: true,
      value(this: Element, options?: ScrollToOptions | number, y?: number) {
        if (!isScroller(this)) {
          return;
        }
        const top = typeof options === 'number' ? y : options?.top;
        if (top != null) {
          setScrollTop(this, top);
        }
      },
    },
    getBoundingClientRect: {
      configurable: true,
      writable: true,
      value(this: Element) {
        if (isScroller(this)) {
          return rect(0, SCROLLER_HEIGHT);
        }
        const item = getItemOffset(this);
        if (item) {
          return rect(item.offset - getScrollTop(item.scroller), ITEM_HEIGHT);
        }
        return descriptors.getBoundingClientRect.value.call(this);
      },
    },
  });
  Object.defineProperties(prototype, {
    offsetHeight: {
      configurable: true,
      get(this: HTMLElement) {
        if (isScroller(this)) {
          return SCROLLER_HEIGHT;
        }
        return getItemOffset(this) ? ITEM_HEIGHT : descriptors.offsetHeight.get!.call(this);
      },
    },
    offsetTop: {
      configurable: true,
      get(this: HTMLElement) {
        const item = getItemOffset(this);
        return item ? item.offset : descriptors.offsetTop.get!.call(this);
      },
    },
  });

  return function restore() {
    const { offsetHeight, offsetTop, scrollTo, ...elementDescriptors } = descriptors;
    Object.defineProperties(Element.prototype, elementDescriptors);
    if (scrollTo) {
      Object.defineProperty(Element.prototype, 'scrollTo', scrollTo);
    } else {
      Reflect.deleteProperty(Element.prototype, 'scrollTo');
    }
    Object.defineProperties(prototype, { offsetHeight, offsetTop });
  };
}

/**
 * Behavior shared by popups that navigate a list of items (Select, Combobox, Menu). The
 * assertions describe what the user sees (highlight, focus, scroll positions) rather than how
 * the component gets there, so any implementation can be checked against them.
 */
export function popupListConformanceTests(config: PopupListTestConfig) {
  const {
    createComponent,
    itemRole,
    focusModel = 'dom',
    homeEnd = true,
    selectable = false,
    enterSpaceOpen = true,
    typeahead = true,
    modal = true,
    triggerClickCloses = true,
    listEnd,
  } = config;

  function buildList(options: RenderListOptions): RenderedElement {
    const {
      root,
      items = ITEMS,
      disabledItems = [],
      onItemClick,
      onOutsideClick,
      wrap = (node) => node,
    } = options;
    return wrap(
      <div>
        <button type="button" data-testid="before">
          Before
        </button>
        {createComponent({
          root,
          items,
          disabledItems,
          onItemClick,
          scrollerStyle: {
            height: `${SCROLLER_HEIGHT}px`,
            'max-height': 'none',
            'overflow-y': 'auto',
            padding: '0',
          },
          itemStyle: { height: `${ITEM_HEIGHT}px`, 'box-sizing': 'border-box', margin: '0' },
        })}
        <button type="button" data-testid="after" onClick={onOutsideClick}>
          After
        </button>
      </div>,
    );
  }

  // Solid: async like upstream's `render`, which lets mount-time frames (e.g. a surrounding
  // Dialog's initial focus) run before the test acts.
  async function renderList(options: RenderListOptions = {}) {
    const result = render(() => buildList(options));
    await Promise.resolve();
    await waitSingleFrame();
    flush();
    return { ...result, user: setupUser() };
  }

  function getTrigger() {
    return screen.getByTestId('trigger');
  }

  function getItem(index: number) {
    return screen.getByRole(itemRole, { name: ITEMS[index] });
  }

  function getHighlightedIndex() {
    const highlighted = screen
      .queryAllByRole(itemRole)
      .filter((item) => item.hasAttribute('data-highlighted'));
    if (highlighted.length > 1) {
      throw new Error(`Popup list conformance: ${highlighted.length} items are highlighted.`);
    }
    return highlighted.length ? ITEMS.indexOf(highlighted[0].textContent ?? '') : -1;
  }

  function getHighlightedText() {
    return screen.queryAllByRole(itemRole).find((item) => item.hasAttribute('data-highlighted'))
      ?.textContent;
  }

  function getFocusOwner() {
    const active = document.activeElement;
    if (active === getTrigger()) {
      return 'trigger';
    }
    if (screen.queryAllByRole(itemRole).some((item) => item.contains(active))) {
      return 'item';
    }
    if (screen.queryByTestId('popup')?.contains(active)) {
      return 'popup';
    }
    return 'outside';
  }

  function isFullyVisible(item: HTMLElement) {
    const itemRect = item.getBoundingClientRect();
    const scrollerRect = screen.getByTestId('scroller').getBoundingClientRect();
    return itemRect.top >= scrollerRect.top - 1 && itemRect.bottom <= scrollerRect.bottom + 1;
  }

  async function settle() {
    await waitSingleFrame();
    flush();
    await waitSingleFrame();
    flush();
  }

  async function waitForOpen() {
    await waitFor(() => {
      expect(getTrigger()).toHaveAttribute('aria-expanded', 'true');
    });
    await waitFor(() => {
      expect(screen.getAllByRole(itemRole)[0]).toBeVisible();
    });
    // Let opening focus and scroll work scheduled in animation frames settle.
    await settle();
  }

  async function waitForClosed() {
    await waitFor(() => {
      expect(getTrigger()).toHaveAttribute('aria-expanded', 'false');
    });
  }

  async function focusTrigger() {
    getTrigger().focus();
    flush();
  }

  async function openWithMouse(user: User) {
    await user.click(getTrigger());
    await waitForOpen();
  }

  async function openWithKeyboard(user: User) {
    await focusTrigger();
    await user.keyboard('{ArrowDown}');
    await waitForOpen();
    await waitFor(() => {
      expect(getHighlightedIndex()).not.toBe(-1);
    });
    return getHighlightedIndex();
  }

  /** Real focus moves to the highlighted item, or stays on the trigger and points at it. */
  async function expectFocusOnItem(index: number) {
    const trigger = getTrigger();
    if (focusModel === 'virtual') {
      await waitFor(() => {
        expect(trigger).toHaveAttribute('aria-activedescendant', getItem(index).id);
      });
      expect(trigger).toHaveFocus();
    } else {
      await waitFor(() => {
        expect(getItem(index)).toHaveFocus();
      });
    }
  }

  /** Nothing is highlighted, and no element is announced as the active descendant either. */
  async function expectNoHighlight() {
    await waitFor(() => {
      expect(getHighlightedIndex()).toBe(-1);
    });
    if (focusModel === 'virtual') {
      expect(getTrigger()).not.toHaveAttribute('aria-activedescendant');
    }
  }

  /** Where the highlight lands after moving past an end of a list of `count` items. */
  function pastEnd(edge: 'first' | 'last', count: number) {
    if (listEnd === 'escape') {
      return -1;
    }
    if (listEnd === 'wrap') {
      return edge === 'first' ? count - 1 : 0;
    }
    return edge === 'first' ? 0 : count - 1;
  }

  async function navigateTo(user: User, from: number, to: number) {
    const key = to > from ? '{ArrowDown}' : '{ArrowUp}';
    for (let i = 0; i < Math.abs(to - from); i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await user.keyboard(key);
    }
    await waitFor(() => {
      expect(getHighlightedIndex()).toBe(to);
    });
  }

  function createSpies() {
    const activated: string[] = [];
    const onValueChange = vi.fn();
    return {
      activated,
      onValueChange,
      options: {
        root: selectable ? { onValueChange } : undefined,
        onItemClick: (event: MouseEvent & { currentTarget: HTMLElement }) => {
          activated.push(event.currentTarget.textContent ?? '');
        },
      } satisfies RenderListOptions,
      expectNothingCommitted() {
        expect(activated).toEqual([]);
        expect(onValueChange).not.toHaveBeenCalled();
      },
    };
  }

  describe('Popup list conformance', () => {
    describe('pointer', () => {
      it('highlights and focuses the hovered item', async () => {
        const { user } = await renderList();
        await openWithMouse(user);

        await user.hover(getItem(2));

        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(2);
        });
        await expectFocusOnItem(2);
      });

      it('clears the highlight when the pointer leaves the list without leaving focus on an item', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        await openWithMouse(user);

        await user.hover(getItem(1));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });

        await user.hover(screen.getByTestId('after'));

        await expectNoHighlight();
        // A focused item that no longer looks highlighted would still respond to Enter.
        await waitFor(() => {
          expect(getFocusOwner()).toBe(focusModel === 'virtual' ? 'trigger' : 'popup');
        });
        await user.keyboard('{Enter}');
        await settle();
        spies.expectNothingCommitted();
      });

      it('continues keyboard navigation from the hovered item', async () => {
        const { user } = await renderList();
        await openWithMouse(user);
        await user.hover(getItem(4));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(4);
        });

        await user.keyboard('{ArrowDown}');

        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(5);
        });
        await expectFocusOnItem(5);
      });

      it('activates the hovered item with Enter', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        await openWithMouse(user);
        await user.hover(getItem(6));
        await expectFocusOnItem(6);

        await user.keyboard('{Enter}');

        await waitForClosed();
        expect(spies.activated).toEqual([ITEMS[6]]);
        // `onValueChange` is only passed to selectable lists.
        expect(spies.onValueChange.mock.calls.map(([value]) => value)).toEqual(
          selectable ? [ITEMS[6]] : [],
        );
      });

      it('lets the pointer take the highlight back after keyboard navigation', async () => {
        const { user } = await renderList();
        const start = await openWithKeyboard(user);
        await navigateTo(user, start, 3);

        await user.hover(getItem(1));

        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });
        await expectFocusOnItem(1);
      });

      it('keeps the highlight when a touch scroll starts on the highlighted item', async () => {
        const { user } = await renderList();
        await openWithMouse(user);
        await user.hover(getItem(2));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(2);
        });

        // The browser takes the touch over for scrolling, cancels the pointer and it leaves.
        const touched = getItem(2);
        fireEvent.pointerDown(touched, { pointerType: 'touch' });
        fireEvent.pointerCancel(touched, { pointerType: 'touch' });
        fireEvent.pointerLeave(touched, {
          pointerType: 'touch',
          relatedTarget: screen.getByTestId('after'),
        });
        await settle();

        expect(getHighlightedIndex()).toBe(2);
      });

      it('keeps the highlight when the pointer moves straight onto content inside another item', async () => {
        const { user } = await renderList();
        await openWithMouse(user);
        await user.hover(getItem(1));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });

        const nextItemContent = getItem(2).firstElementChild;
        expect(nextItemContent).toBeInstanceOf(HTMLElement);
        fireEvent.pointerLeave(getItem(1), {
          pointerType: 'mouse',
          relatedTarget: nextItemContent,
        });
        await settle();

        expect(getHighlightedIndex()).toBe(1);
      });

      it('clears the highlight when the pointer leaves an item to outside the document', async () => {
        const { user } = await renderList();
        await openWithMouse(user);
        await user.hover(getItem(1));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });

        // Solid: the native `relatedTarget` (null) reaches the handler; React reports `window`.
        fireEvent.pointerLeave(getItem(1), { pointerType: 'mouse', relatedTarget: null });
        await settle();

        expect(getHighlightedIndex()).toBe(-1);
      });

      it('does not activate a disabled item', async () => {
        const onItemClick = vi.fn();
        const onValueChange = vi.fn();
        const { user } = await renderList({
          root: selectable ? { onValueChange } : undefined,
          disabledItems: [ITEMS[1]],
          onItemClick,
        });
        await openWithMouse(user);
        expect(getItem(1)).toHaveAttribute('aria-disabled', 'true');

        await user.hover(getItem(1));
        await user.keyboard('{Enter}');
        await settle();

        expect(onItemClick).not.toHaveBeenCalled();
        expect(onValueChange).not.toHaveBeenCalled();

        await user.click(getItem(1));
        await settle();

        expect(onItemClick).not.toHaveBeenCalled();
        expect(onValueChange).not.toHaveBeenCalled();
        expect(getTrigger()).toHaveAttribute('aria-expanded', 'true');
        expect(getItem(1)).not.toHaveAttribute('data-selected');

        // An enabled item must reach the same callbacks, so disconnected handlers cannot pass.
        await user.click(getItem(2));
        expect(onItemClick).toHaveBeenCalledTimes(1);
        // `onValueChange` is only passed to selectable lists.
        expect(onValueChange.mock.calls.map(([value]) => value)).toEqual(
          selectable ? [ITEMS[2]] : [],
        );
      });

      it('ignores right clicks on the trigger and on items', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);

        await user.pointer({ keys: '[MouseRight]', target: getTrigger() });
        await settle();
        expect(getTrigger()).toHaveAttribute('aria-expanded', 'false');

        await openWithMouse(user);
        await user.pointer({ keys: '[MouseRight]', target: getItem(2) });
        await settle();

        expect(getTrigger()).toHaveAttribute('aria-expanded', 'true');
        spies.expectNothingCommitted();
      });

      it('keeps the keyboard highlight while the list scrolls under a resting pointer', async ({
        onTestFinished,
      }) => {
        onTestFinished(stubListLayout(itemRole));
        const { user } = await renderList();
        await openWithMouse(user);

        await user.hover(getItem(1));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });

        // Solid: upstream hovers with real browser input. Here the boundary events a browser fires
        // as items move under a resting pointer (no `mousemove`) are fired by hand after each step.
        const scroller = screen.getByTestId('scroller');
        // The pointer rests over the middle of item 1's original position.
        const pointerY = ITEM_HEIGHT * 1.5;
        let hovered = getItem(1);
        for (let index = 2; index <= 9; index += 1) {
          // eslint-disable-next-line no-await-in-loop
          await user.keyboard('{ArrowDown}');
          const under = getItem(Math.floor((pointerY + scroller.scrollTop) / ITEM_HEIGHT));
          if (under !== hovered) {
            fireEvent.pointerOut(hovered, { pointerType: 'mouse', relatedTarget: under });
            fireEvent.pointerLeave(hovered, { pointerType: 'mouse', relatedTarget: under });
            fireEvent.mouseOut(hovered, { relatedTarget: under });
            fireEvent.mouseLeave(hovered, { relatedTarget: under });
            fireEvent.pointerOver(under, { pointerType: 'mouse', relatedTarget: hovered });
            fireEvent.pointerEnter(under, { pointerType: 'mouse', relatedTarget: hovered });
            fireEvent.mouseOver(under, { relatedTarget: hovered });
            fireEvent.mouseEnter(under, { relatedTarget: hovered });
            hovered = under;
          }
        }
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(9);
        });
        // The list scrolled, so the pointer ended up over another item.
        expect(hovered).not.toBe(getItem(1));
        await settle();

        expect(getHighlightedIndex()).toBe(9);
      });

      it('does not scroll the list when hovering a partially visible item at either edge', async ({
        onTestFinished,
      }) => {
        onTestFinished(stubListLayout(itemRole));
        const { user } = await renderList();
        await openWithMouse(user);
        const scroller = screen.getByTestId('scroller');
        expect(scroller.scrollTop).toBe(0);

        // Item 3 spans 90-120px, so only its top 10px are visible.
        await user.hover(getItem(3));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(3);
        });
        await settle();
        expect(scroller.scrollTop).toBe(0);

        // Item 1 spans 30-60px, so only its bottom 15px are visible.
        scroller.scrollTop = 45;
        await waitSingleFrame();
        flush();
        await user.hover(getItem(1));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });
        await settle();
        expect(scroller.scrollTop).toBe(45);
      });
    });

    describe('opening', () => {
      it('starts without a highlight after a pointer opening', async () => {
        const { user } = await renderList();
        await openWithMouse(user);

        await expectNoHighlight();
        expect(getFocusOwner()).toBe(focusModel === 'virtual' ? 'trigger' : 'popup');

        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(0);
        });
        await expectFocusOnItem(0);
      });

      it('opens on the first item with ArrowDown', async () => {
        const { user } = await renderList();
        await focusTrigger();

        await user.keyboard('{ArrowDown}');
        await waitForOpen();

        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(0);
        });
        await expectFocusOnItem(0);
      });

      it('opens on the last item with ArrowUp', async () => {
        const { user } = await renderList();
        await focusTrigger();

        await user.keyboard('{ArrowUp}');
        await waitForOpen();

        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(ITEMS.length - 1);
        });
        await expectFocusOnItem(ITEMS.length - 1);
      });

      it('scrolls the last item into view when opening with ArrowUp', async ({
        onTestFinished,
      }) => {
        onTestFinished(stubListLayout(itemRole));
        const { user } = await renderList();
        await focusTrigger();

        await user.keyboard('{ArrowUp}');
        await waitForOpen();

        await waitFor(() => {
          expect(isFullyVisible(getItem(ITEMS.length - 1))).toBe(true);
        });
      });

      it('opens past a disabled first item', async () => {
        const { user } = await renderList({ disabledItems: [ITEMS[0]] });

        const start = await openWithKeyboard(user);

        expect(start).toBe(1);
      });

      if (enterSpaceOpen) {
        it.each(['{Enter}', ' '])('opens with %s without activating an item', async (key) => {
          const spies = createSpies();
          const { user } = await renderList(spies.options);
          await focusTrigger();

          await user.keyboard(key);
          await waitForOpen();
          await settle();

          expect(getTrigger()).toHaveAttribute('aria-expanded', 'true');
          spies.expectNothingCommitted();
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(0);
          });
          await expectFocusOnItem(0);
        });
      }

      it('starts fresh when reopened after Escape', async () => {
        const { user } = await renderList();
        const start = await openWithKeyboard(user);
        await navigateTo(user, start, 7);
        await user.keyboard('{Escape}');
        await waitForClosed();

        await openWithMouse(user);

        await expectNoHighlight();
      });

      if (selectable) {
        it.each(['{ArrowDown}', '{ArrowUp}'])('opens on the selected item with %s', async (key) => {
          const { user } = await renderList({ root: { defaultValue: ITEMS[8] } });
          await focusTrigger();

          await user.keyboard(key);
          await waitForOpen();

          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(8);
          });
        });

        it('marks only the selected item as selected', async () => {
          const { user } = await renderList({ root: { defaultValue: ITEMS[8] } });
          await openWithMouse(user);

          expect(getItem(8)).toHaveAttribute('aria-selected', 'true');
          expect(getItem(2)).toHaveAttribute('aria-selected', 'false');
        });

        it('reveals and highlights the selected item when opening', async ({ onTestFinished }) => {
          onTestFinished(stubListLayout(itemRole));
          const { user } = await renderList({ root: { defaultValue: ITEMS[8] } });
          await openWithMouse(user);

          await waitFor(() => {
            expect(isFullyVisible(getItem(8))).toBe(true);
          });
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(8);
          });
        });
      }
    });

    describe('keyboard', () => {
      it('moves the highlight one item at a time with the arrow keys', async () => {
        const { user } = await renderList();
        const start = await openWithKeyboard(user);

        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(start + 1);
        });

        await user.keyboard('{ArrowUp}');
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(start);
        });
      });

      it('moves focus along with the highlight', async () => {
        const { user } = await renderList();
        const start = await openWithKeyboard(user);
        await expectFocusOnItem(start);

        await user.keyboard('{ArrowDown}');
        await expectFocusOnItem(start + 1);

        await user.keyboard('{ArrowUp}');
        await expectFocusOnItem(start);
      });

      it.each(['{Enter}', ' '])('activates the highlighted item once with %s', async (key) => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        const start = await openWithKeyboard(user);
        await user.keyboard('{ArrowDown}');
        await expectFocusOnItem(start + 1);

        await user.keyboard(key);

        await waitForClosed();
        expect(spies.activated).toEqual([ITEMS[start + 1]]);
        // `onValueChange` is only passed to selectable lists.
        expect(spies.onValueChange.mock.calls.map(([value]) => value)).toEqual(
          selectable ? [ITEMS[start + 1]] : [],
        );
        await waitFor(() => {
          expect(getTrigger()).toHaveFocus();
        });
      });

      it('does not submit a surrounding form', async () => {
        const onSubmit = vi.fn();
        const { user } = await renderList({
          wrap: (node) => (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onSubmit();
              }}
            >
              {node}
              {/* Without a submit button, a form with more than one field never submits implicitly. */}
              <button type="submit">Submit</button>
            </form>
          ),
        });

        await openWithMouse(user);
        await user.keyboard('{Escape}');
        await waitForClosed();
        if (enterSpaceOpen) {
          await focusTrigger();
          await user.keyboard('{Enter}');
          await waitForOpen();
          await user.keyboard('{Escape}');
          await waitForClosed();
        }
        const start = await openWithKeyboard(user);
        await navigateTo(user, start, start + 1);
        await user.keyboard('{Enter}');
        await waitForClosed();

        expect(onSubmit).not.toHaveBeenCalled();
      });

      it('stops on a disabled item while navigating', async () => {
        const { user } = await renderList({ disabledItems: [ITEMS[2]] });
        const start = await openWithKeyboard(user);
        expect(start).toBe(0);

        await navigateTo(user, 0, 1);
        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(2);
        });

        await user.keyboard('{ArrowUp}');
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });
      });

      if (homeEnd) {
        it('moves the highlight to the last and first items with End and Home', async () => {
          const { user } = await renderList();
          await openWithKeyboard(user);

          await user.keyboard('{End}');
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(ITEMS.length - 1);
          });

          await user.keyboard('{Home}');
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(0);
          });
        });

        it('scrolls the last and first items into view with End and Home', async ({
          onTestFinished,
        }) => {
          onTestFinished(stubListLayout(itemRole));
          const { user } = await renderList();
          await openWithKeyboard(user);

          await user.keyboard('{End}');
          await waitFor(() => {
            expect(isFullyVisible(getItem(ITEMS.length - 1))).toBe(true);
          });

          await user.keyboard('{Home}');
          await waitFor(() => {
            expect(isFullyVisible(getItem(0))).toBe(true);
          });
        });

        it('moves to disabled ends with End and Home', async () => {
          const { user } = await renderList({
            disabledItems: [ITEMS[0], ITEMS[ITEMS.length - 1]],
          });
          await openWithKeyboard(user);

          await user.keyboard('{End}');
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(ITEMS.length - 1);
          });

          await user.keyboard('{Home}');
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(0);
          });
        });
      }

      it('scrolls the highlighted item into view in both directions, only as far as needed', async ({
        onTestFinished,
      }) => {
        onTestFinished(stubListLayout(itemRole));
        const { user } = await renderList();
        const start = await openWithKeyboard(user);
        const scroller = screen.getByTestId('scroller');

        await navigateTo(user, start, 8);
        await waitFor(() => {
          expect(isFullyVisible(getItem(8))).toBe(true);
        });

        // Moving to an item that is already visible doesn't scroll.
        const scrollTop = scroller.scrollTop;
        await navigateTo(user, 8, 7);
        await settle();
        expect(scroller.scrollTop).toBe(scrollTop);

        // Moving one item past the edge scrolls by about one item, rather than recentering.
        await navigateTo(user, 7, 9);
        await waitFor(() => {
          expect(isFullyVisible(getItem(9))).toBe(true);
        });
        expect(scroller.scrollTop - scrollTop).toBeLessThanOrEqual(ITEM_HEIGHT + 1);

        await navigateTo(user, 9, 2);
        await waitFor(() => {
          expect(isFullyVisible(getItem(2))).toBe(true);
        });
      });

      if (typeahead) {
        it('reveals an item reached by typing its label', async ({ onTestFinished }) => {
          onTestFinished(stubListLayout(itemRole));
          const { user } = await renderList();
          await openWithKeyboard(user);

          await user.keyboard('Item 9');

          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(9);
          });
          await waitFor(() => {
            expect(isFullyVisible(getItem(9))).toBe(true);
          });
        });

        it('starts a new typeahead search after a pause', async () => {
          const items = ['Alpha', 'Bravo', 'Charlie'];
          const { user } = await renderList({ items });
          await focusTrigger();
          await user.keyboard('{ArrowDown}');
          await waitForOpen();

          await user.keyboard('b');
          await waitFor(() => {
            expect(getHighlightedText()).toBe('Bravo');
          });

          // Longer than the typeahead reset delay, so `c` is a new search and not `bc`.
          await wait(1000);
          flush();
          await user.keyboard('c');

          await waitFor(() => {
            expect(getHighlightedText()).toBe('Charlie');
          });
        });
      }

      it('prevents the default scrolling of navigation keys', async () => {
        const { user } = await renderList();
        await expectFocusOnItem(await openWithKeyboard(user));

        for (const key of homeEnd
          ? ['ArrowDown', 'ArrowUp', 'End', 'Home']
          : ['ArrowDown', 'ArrowUp']) {
          const target = document.activeElement ?? document.body;
          // `fireEvent` returns `false` when a handler prevented the default action.
          expect(fireEvent.keyDown(target, { key })).toBe(false);
        }
      });
    });

    describe('list boundaries', () => {
      const pastEndVerb = { wrap: 'wraps', stop: 'stops', escape: 'leaves the list' }[listEnd];

      it(`${pastEndVerb} past the first item`, async () => {
        const { user } = await renderList();
        const start = await openWithKeyboard(user);
        expect(start).toBe(0);

        await user.keyboard('{ArrowUp}');

        const expected = pastEnd('first', ITEMS.length);
        if (expected === -1) {
          await expectNoHighlight();
        } else {
          await waitFor(() => {
            // eslint-disable-next-line vitest/no-conditional-expect -- where the highlight lands depends on the suite's `listEnd`
            expect(getHighlightedIndex()).toBe(expected);
          });
        }
      });

      it(`${pastEndVerb} past the last item`, async () => {
        const { user } = await renderList();
        await focusTrigger();
        await user.keyboard('{ArrowUp}');
        await waitForOpen();
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(ITEMS.length - 1);
        });

        await user.keyboard('{ArrowDown}');

        const expected = pastEnd('last', ITEMS.length);
        if (expected === -1) {
          await expectNoHighlight();
        } else {
          await waitFor(() => {
            // eslint-disable-next-line vitest/no-conditional-expect -- where the highlight lands depends on the suite's `listEnd`
            expect(getHighlightedIndex()).toBe(expected);
          });
        }
      });

      // Only wrapping moves the highlight to an item that may be scrolled out of view.
      it.skipIf(listEnd !== 'wrap')(
        'scrolls the first item into view when wrapping past the last item',
        async ({ onTestFinished }) => {
          onTestFinished(stubListLayout(itemRole));
          const { user } = await renderList();
          await focusTrigger();
          await user.keyboard('{ArrowUp}');
          await waitForOpen();
          await waitFor(() => {
            expect(getHighlightedIndex()).toBe(ITEMS.length - 1);
          });

          await user.keyboard('{ArrowDown}');

          await waitFor(() => {
            expect(isFullyVisible(getItem(0))).toBe(true);
          });
        },
      );

      it('keeps a single item reachable', async () => {
        const spies = createSpies();
        const { user } = await renderList({ ...spies.options, items: [ITEMS[0]] });
        await openWithKeyboard(user);

        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(listEnd === 'escape' ? -1 : 0);
        });
        if (listEnd === 'escape') {
          await user.keyboard('{ArrowDown}');
        }
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(0);
        });

        await user.keyboard('{Enter}');
        await waitForClosed();
        expect(spies.activated).toEqual([ITEMS[0]]);
      });

      it('opens and handles keys without losing focus when the list is empty', async () => {
        const { user } = await renderList({ items: [] });
        await focusTrigger();

        const focusOwner = focusModel === 'virtual' ? 'trigger' : 'popup';

        await user.keyboard('{ArrowDown}');
        await waitFor(() => {
          expect(getTrigger()).toHaveAttribute('aria-expanded', 'true');
        });
        await waitFor(() => {
          expect(getFocusOwner()).toBe(focusOwner);
        });

        await user.keyboard('{ArrowDown}{ArrowUp}{Enter}');
        await settle();

        expect(getFocusOwner()).toBe(focusOwner);
      });

      it('does not activate anything when every item is disabled', async () => {
        const spies = createSpies();
        const { user } = await renderList({ ...spies.options, disabledItems: ITEMS });
        await focusTrigger();

        await user.keyboard('{ArrowDown}');
        await waitForOpen();
        await user.keyboard('{ArrowDown}{ArrowUp}{Enter}');
        await settle();

        spies.expectNothingCommitted();
        expect(['trigger', 'item', 'popup']).toContain(getFocusOwner());
      });
    });

    describe('dismissal', () => {
      it('closes on Escape without committing, and keeps focus on the trigger', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        const start = await openWithKeyboard(user);
        await navigateTo(user, start, start + 1);

        await user.keyboard('{Escape}');

        await waitForClosed();
        await waitFor(() => {
          expect(getTrigger()).toHaveFocus();
        });
        expect(getTrigger()).not.toHaveAttribute('aria-activedescendant');
        spies.expectNothingCommitted();
      });

      it('closes on Tab without committing, and moves focus past the trigger', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        const start = await openWithKeyboard(user);
        await navigateTo(user, start, start + 1);

        await user.keyboard('{Tab}');

        await waitForClosed();
        await waitFor(() => {
          expect(screen.getByTestId('after')).toHaveFocus();
        });
        spies.expectNothingCommitted();
      });

      it('closes on Shift+Tab without committing, and moves focus to the element before the popup', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        const start = await openWithKeyboard(user);
        await navigateTo(user, start, start + 1);

        await user.keyboard('{Shift>}{Tab}{/Shift}');

        await waitForClosed();
        // The popup follows the trigger in focus order, unless focus never left the trigger.
        await waitFor(() => {
          expect(screen.getByTestId(focusModel === 'virtual' ? 'before' : 'trigger')).toHaveFocus();
        });
        spies.expectNothingCommitted();
      });

      it('closes on an outside press without committing', async () => {
        const spies = createSpies();
        const { user } = await renderList(spies.options);
        await openWithMouse(user);
        await user.hover(getItem(1));
        await waitFor(() => {
          expect(getHighlightedIndex()).toBe(1);
        });

        await user.click(document.body);

        await waitForClosed();
        spies.expectNothingCommitted();
      });

      // Solid: 'closes on a real outside click ...' is dropped (see the header). `modal` is still
      // accepted so call sites stay one-to-one with upstream.
      void modal;

      if (triggerClickCloses) {
        it('closes when the trigger is clicked again', async () => {
          const { user } = await renderList();
          await openWithMouse(user);

          await user.click(getTrigger());

          await waitForClosed();
          await settle();
          expect(getTrigger()).toHaveAttribute('aria-expanded', 'false');
        });
      }

      it('closes only itself on Escape inside a dialog', async () => {
        const { user } = await renderList({
          wrap: (node) => (
            <Dialog.Root defaultOpen>
              <Dialog.Portal>
                <Dialog.Popup data-testid="dialog">{node}</Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          ),
        });
        await openWithKeyboard(user);

        await user.keyboard('{Escape}');

        await waitForClosed();
        expect(screen.getByTestId('dialog')).toBeVisible();

        await user.keyboard('{Escape}');
        await waitFor(() => {
          expect(screen.queryByTestId('dialog')).toBe(null);
        });
      });
    });
  });
}

interface RenderListOptions {
  root?: Record<string, unknown> | undefined;
  items?: readonly string[] | undefined;
  disabledItems?: readonly string[] | undefined;
  onItemClick?: ((event: MouseEvent & { currentTarget: HTMLElement }) => void) | undefined;
  /** Click handler for the button rendered after the component. */
  onOutsideClick?: ((event: MouseEvent) => void) | undefined;
  /** Wraps the rendered tree, such as in a form or a dialog. */
  wrap?: ((node: RenderedElement) => RenderedElement) | undefined;
}

export interface PopupListTestProps {
  /** Props for the root part. */
  root?: Record<string, unknown> | undefined;
  /** Labels to render as items, in order. Each label is also the item's value. */
  items: readonly string[];
  /** Labels of the items to render as disabled. */
  disabledItems: readonly string[];
  /** Click handler attached to every item. */
  onItemClick?: ((event: MouseEvent & { currentTarget: HTMLElement }) => void) | undefined;
  /** Styles for the element that scrolls the items. */
  scrollerStyle: JSX.CSSProperties;
  /** Styles for each item. */
  itemStyle: JSX.CSSProperties;
}

export interface PopupListTestConfig {
  /**
   * Renders the component. The element that opens the popup (and keeps focus while it is closed)
   * needs `data-testid="trigger"`, the popup `data-testid="popup"` and the element that scrolls
   * the items `data-testid="scroller"`.
   */
  createComponent: (props: PopupListTestProps) => JSX.Element;
  itemRole: 'option' | 'menuitem';
  /**
   * `virtual` when focus stays on the trigger while the highlight moves (`aria-activedescendant`).
   * @default 'dom'
   */
  focusModel?: 'dom' | 'virtual';
  /**
   * Whether Home and End move the highlight. Comboboxes leave them to the input caret.
   * @default true
   */
  homeEnd?: boolean;
  /**
   * Whether the component has a value. When `true`, `root` receives `defaultValue` and
   * `onValueChange`; activating an item must call `onValueChange` with its label, and opening
   * must highlight, reveal, and mark the selected item with `aria-selected`.
   * @default false
   */
  selectable?: boolean;
  /**
   * Whether Enter and Space open the popup from the trigger.
   * @default true
   */
  enterSpaceOpen?: boolean;
  /**
   * Whether typing moves the highlight to a matching item, rather than filtering the list.
   * @default true
   */
  typeahead?: boolean;
  /**
   * Whether the open popup blocks pointer interaction with the rest of the page.
   * Solid: only read by the dropped real-click case (see the header).
   * @default true
   */
  modal?: boolean;
  /**
   * Whether clicking the trigger while the popup is open closes it.
   * @default true
   */
  triggerClickCloses?: boolean;
  /**
   * What the arrow keys do past the first or last item: `wrap` to the other end, `stop` there,
   * or `escape` the list, clearing the highlight.
   */
  listEnd: 'wrap' | 'stop' | 'escape';
}
