// Port of packages/react/test/viewportConformanceTests.tsx (+ test/wait.ts `waitSingleFrame`)
//
// Solid deviations:
// - `render` is `test-utils`' synchronous `render(() => ...)`; `act` becomes `flush()`, `user` is a
//   `userEvent.setup()` instance, and `setProps` / `rerender` become signals.
// - `createComponent` receives a props object whose `triggers` is a getter (the list changes during
//   a test). Call sites render it with `<For>` and strip `key`: a trigger object is replaced only
//   when its `key` changes, so `<For>`'s identity keying remounts the trigger as React's `key` does.
//   Positioned triggers also carry a `ref` from the suite (see below).
// - `renderContent` returns JSX; call sites pass the Root's `payload` getter to it inside JSX.
// - `ignoreActWarnings` and `resetBrowserPointer` have no counterpart (no act warnings; no real
//   pointer in jsdom).
// - 'morphing containers' is `describe.skipIf(isJSDOM)` upstream. In a real browser it uses
//   upstream's keyframe stylesheet (`getMorphAnimationStyles`). It also runs in jsdom, with the
//   containers' transitions simulated by `test/simulateCssTransitions`: the morph stylesheet's
//   values (`[data-starting-style]` on the current container, `[data-ending-style]` on the previous
//   one, under `[data-transitioning]`) are the simulated style, and an animation finishes on its
//   own after the stylesheet's duration. Upstream's keyframe-animation stylesheets become this
//   transition stylesheet (jsdom runs neither; the simulation models transitions, which start
//   when the style changes, not when a matching element is inserted). Trigger positions are
//   stubbed `getBoundingClientRect` results (installed by the trigger's `ref`) instead of
//   `position: absolute` styles.
// Dropped:
// - The `strict: true` variant of 'does not restart a transition when the active trigger remounts
//   while closed and retained': StrictMode is React-only.
// - 'anchors a transitioning fixed positioner with a smaller visual viewport / a transformed
//   portal' (`skipIf(isJSDOM)`): they compare the positioner's laid-out rect, resolved by the
//   browser from `calc(100% - ...)` against the visual viewport or a transformed containing block,
//   with the anchor's; jsdom has no layout or `visualViewport`. The styles the middleware writes are
//   covered by `utils/popups/positioning/adaptiveOriginMiddleware.test.ts`.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMemo, createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { cleanup, flush, render as testRender, screen, waitFor } from './utils';
import { simulateCssTransitions } from './simulateCssTransitions';
import { isJSDOM } from '../src/base-utils/testUtils';
import { DirectionProvider } from '../src/direction-provider';
import type { Side } from '../src/internals/useAnchorPositioning';

/** Port of packages/react/test/wait.ts `waitSingleFrame`. */
function waitSingleFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

/**
 * Solid: stands in for the morph stylesheets (see the header). Returns a function that restores
 * the globals.
 */
function simulateMorphTransitions(durationMs: number) {
  const restore = simulateCssTransitions({
    selector: '[data-current], [data-previous]',
    duration: durationMs,
    computeStyle: (element) => {
      if (!element.closest('[data-transitioning]')) {
        return 'rest';
      }
      if (element.hasAttribute('data-current')) {
        return element.hasAttribute('data-starting-style') ? 'from' : 'rest';
      }
      return element.hasAttribute('data-ending-style') ? 'to' : 'rest';
    },
  });

  // Finish each simulated transition once it has run for the stylesheet's duration.
  const startTimes = new WeakMap<Animation, number>();
  const interval = setInterval(() => {
    const now = performance.now();
    document.getAnimations().forEach((animation) => {
      const start = startTimes.get(animation);
      if (start === undefined) {
        startTimes.set(animation, now);
      } else if (now - start >= durationMs) {
        animation.finish();
        flush();
      }
    });
  }, 10);

  return () => {
    clearInterval(interval);
    restore();
  };
}

/** Port of upstream's `getMorphAnimationStyles`: used as is in real browsers. */
function getMorphAnimationStyles(duration: string) {
  return `
    [data-transitioning] [data-previous] {
      animation: slide-out ${duration} ease-out forwards;
    }
    [data-transitioning] [data-current] {
      animation: slide-in ${duration} ease-out forwards;
    }
    @keyframes slide-out {
      from { transform: translateX(0); opacity: 1; }
      to { transform: translateX(-30%); opacity: 0; }
    }
    @keyframes slide-in {
      from { transform: translateX(30%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
  `;
}

/**
 * Tests the morphing behavior that `usePopupViewport` gives every `*.Viewport` part:
 * the `current`/`previous` containers, the transition attributes, and popup anchoring.
 */
export function viewportConformanceTests(config: ViewportTestConfig) {
  const { createComponent, render, openOn } = config;

  async function activateTrigger(trigger: HTMLElement, user: User) {
    if (openOn === 'click') {
      await user.click(trigger);
      flush();
      return;
    }

    await waitSingleFrame();
    trigger.focus();
    flush();
  }

  describe('Viewport conformance', () => {
    it('renders children in the `current` container by default', async () => {
      render(() =>
        createComponent({
          root: { open: true },
          triggers: [{ children: 'Trigger' }],
          viewport: { 'data-testid': 'viewport' },
          renderContent: () => <div data-testid="content">Content</div>,
        }),
      );

      const currentContainer = screen.getByTestId('content').closest('[data-current]');
      expect(currentContainer).not.toBe(null);
      expect(currentContainer!.textContent).toBe('Content');
      expect(document.querySelector('[data-previous]')).toBe(null);

      const viewport = screen.getByTestId('viewport');
      expect(viewport).not.toHaveAttribute('data-transitioning');
      expect(viewport).not.toHaveAttribute('data-activation-direction');
    });

    it('remounts the `current` container when the active trigger changes', async () => {
      const user = userEvent.setup();
      render(() =>
        createComponent({
          triggers: [
            { payload: 'first', 'data-testid': 'trigger1', children: 'Trigger 1' },
            { payload: 'second', 'data-testid': 'trigger2', children: 'Trigger 2' },
          ],
          renderContent: (payload) => (
            <>
              {payload === 'first' ? (
                <img data-testid="payload-image-1" src="about:blank" alt="Preview 1" />
              ) : null}
              {payload === 'second' ? (
                <img data-testid="payload-image-2" src="about:blank" alt="Preview 2" />
              ) : null}
            </>
          ),
        }),
      );

      await activateTrigger(screen.getByTestId('trigger1'), user);

      const firstImage = await screen.findByTestId('payload-image-1');
      const firstContainer = firstImage.closest('[data-current]');
      expect(firstContainer).not.toBe(null);

      await activateTrigger(screen.getByTestId('trigger2'), user);

      await waitFor(() => {
        expect(screen.getByTestId('payload-image-2').closest('[data-current]')).not.toBe(null);
      });
      expect(screen.getByTestId('payload-image-2').closest('[data-current]')).not.toBe(
        firstContainer,
      );
    });

    it('does not restart a transition when the active trigger remounts while closed and retained', async () => {
      const user = userEvent.setup();
      const [triggerKey, setTriggerKey] = createSignal('a');

      function Test() {
        // Solid: a new trigger object only when the key changes (React's `key` remount).
        const triggers = createMemo(() => [
          { key: triggerKey(), id: 'trigger', children: 'Trigger' },
        ]);
        return createComponent({
          root: {
            defaultOpen: true,
            defaultTriggerId: 'trigger',
            onOpenChange: (open, eventDetails) => {
              if (!open) {
                eventDetails.preventUnmountOnClose();
              }
            },
          },
          get triggers() {
            return triggers();
          },
          popup: { 'data-testid': 'popup' },
          viewport: { 'data-testid': 'viewport' },
          renderContent: () => 'Content',
        });
      }

      render(() => <Test />);

      await user.keyboard('[Escape]');
      flush();
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-closed');
      });

      setTriggerKey('b');
      flush();

      expect(screen.getByTestId('popup')).toHaveAttribute('data-closed');
      expect(screen.getByTestId('viewport')).not.toHaveAttribute('data-transitioning');
      expect(document.querySelector('[data-previous]')).toBe(null);
    });

    it.each([
      {
        side: 'top',
        direction: 'ltr',
        expected: { position: 'absolute', bottom: '0px', left: '0px' },
      },
      {
        side: 'top',
        direction: 'rtl',
        expected: { position: 'absolute', bottom: '0px', left: '0px' },
      },
      { side: 'bottom', direction: 'ltr', expected: {} },
      { side: 'bottom', direction: 'rtl', expected: {} },
      {
        side: 'left',
        direction: 'ltr',
        expected: { position: 'absolute', top: '0px', right: '0px' },
      },
      {
        side: 'left',
        direction: 'rtl',
        expected: { position: 'absolute', top: '0px', right: '0px' },
      },
      { side: 'right', direction: 'ltr', expected: {} },
      { side: 'right', direction: 'rtl', expected: {} },
      {
        side: 'inline-start',
        direction: 'ltr',
        expected: { position: 'absolute', top: '0px', right: '0px' },
      },
      { side: 'inline-start', direction: 'rtl', expected: {} },
      { side: 'inline-end', direction: 'ltr', expected: {} },
      {
        side: 'inline-end',
        direction: 'rtl',
        expected: { position: 'absolute', top: '0px', right: '0px' },
      },
    ] satisfies AnchoringCase[])(
      'anchors the popup for side=$side in $direction mode',
      async ({ side, direction, expected }) => {
        render(() => (
          <DirectionProvider direction={direction}>
            {createComponent({
              root: { open: true },
              triggers: [{ children: 'Trigger' }],
              positioner: { side, collisionAvoidance: { side: 'none' } },
              popup: { 'data-testid': 'popup' },
              renderContent: () => 'Content',
            })}
          </DirectionProvider>
        ));

        const { style } = screen.getByTestId('popup');
        expect(style.position).toBe(expected.position ?? '');
        expect(style.top).toBe(expected.top ?? '');
        expect(style.right).toBe(expected.right ?? '');
        expect(style.bottom).toBe(expected.bottom ?? '');
        expect(style.left).toBe(expected.left ?? '');
      },
    );

    describe('morphing containers', () => {
      let restoreTransitions: (() => void) | undefined;

      beforeEach(() => {
        globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      });

      afterEach(async () => {
        // Solid: unmount first and let its queued animation lookups run, so nothing reads the
        // simulated `getAnimations` after it is removed.
        cleanup();
        await waitSingleFrame();
        restoreTransitions?.();
        restoreTransitions = undefined;
        globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
      });

      /**
       * Solid: in a real browser, upstream's morph stylesheet (keyframe animations); in jsdom, the
       * simulated morph transitions (see the header).
       */
      function useMorphStyles(duration: string) {
        if (!isJSDOM) {
          const style = document.createElement('style');
          style.textContent = getMorphAnimationStyles(duration);
          document.head.appendChild(style);
          restoreTransitions = () => style.remove();
          return;
        }
        restoreTransitions = simulateMorphTransitions(parseFloat(duration) * 1000);
      }

      function renderPositionedTriggers(
        first: TriggerPosition,
        second: TriggerPosition,
        animationDuration: string,
      ) {
        useMorphStyles(animationDuration);
        return render(() => (
          <div>
            {createComponent({
              triggers: [
                {
                  payload: 0,
                  'data-testid': 'trigger1',
                  ...getTriggerStyle(first),
                  children: 'Trigger 1',
                },
                {
                  payload: 1,
                  'data-testid': 'trigger2',
                  ...getTriggerStyle(second),
                  children: 'Trigger 2',
                },
              ],
              viewport: { 'data-testid': 'viewport' },
              renderContent: (payload) => (
                <div data-testid="content">Content {payload as number}</div>
              ),
            })}
          </div>
        ));
      }

      it('creates morphing containers during transitions', async () => {
        const user = userEvent.setup();
        renderPositionedTriggers({ top: 10, left: 10 }, { top: 100, left: 200 }, '0.3s');

        await activateTrigger(screen.getByTestId('trigger1'), user);
        await waitFor(() => {
          expect(screen.getByText('Content 0')).toBeVisible();
        });
        const viewport = screen.getByTestId('viewport');
        expect(viewport).not.toHaveAttribute('data-transitioning');
        expect(viewport).not.toHaveAttribute('data-activation-direction');

        await activateTrigger(screen.getByTestId('trigger2'), user);

        let previousContainer: HTMLElement | null = null;
        await waitFor(() => {
          previousContainer = document.querySelector('[data-previous]');
          expect(previousContainer).not.toBe(null);
        });

        expect(viewport).toHaveAttribute('data-transitioning', '');
        expect(getActivationDirectionTokens(viewport)).toEqual(['right', 'down']);
        expect(previousContainer).toHaveAttribute('inert');
        expect(previousContainer!.textContent).toBe('Content 0');
        expect(previousContainer!.style.getPropertyValue('--popup-width')).toMatch(
          /^\d+(?:\.\d+)?px$/,
        );
        expect(previousContainer!.style.getPropertyValue('--popup-height')).toMatch(
          /^\d+(?:\.\d+)?px$/,
        );

        const currentContainer = document.querySelector('[data-current]');
        expect(currentContainer).not.toBe(null);
        expect(currentContainer!.textContent).toBe('Content 1');

        // The previous container is removed once the animations finish.
        await waitFor(() => {
          expect(document.querySelector('[data-previous]')).toBe(null);
        });

        expect(viewport).not.toHaveAttribute('data-transitioning');
        expect(document.querySelector('[data-current]')).toBeVisible();
        expect(screen.getByText('Content 1')).toBeVisible();
      });

      it('sets `data-activation-direction` from the previous to the new trigger', async () => {
        const user = userEvent.setup();
        // `getActivationDirection` unit tests cover every direction and the tolerance.
        // This case checks the measured trigger centers reach the attribute.
        renderPositionedTriggers({ top: 100, left: 200 }, { top: 10, left: 10 }, '0.2s');

        await activateTrigger(screen.getByTestId('trigger1'), user);
        await waitFor(() => {
          expect(screen.getByText('Content 0')).toBeVisible();
        });

        await activateTrigger(screen.getByTestId('trigger2'), user);

        await waitFor(() => {
          expect(getActivationDirectionTokens(screen.getByTestId('viewport'))).toEqual([
            'left',
            'up',
          ]);
        });
      });

      it('creates morphing containers after a kept-mounted popup closes and reopens', async () => {
        const user = userEvent.setup();
        useMorphStyles('0.2s');
        const [open, setOpen] = createSignal(false);

        function Test() {
          return (
            <div>
              {createComponent({
                root: {
                  get open() {
                    return open();
                  },
                  onOpenChange: (value) => setOpen(value),
                },
                triggers: [
                  { payload: 0, 'data-testid': 'trigger1', children: 'Trigger 1' },
                  { payload: 1, 'data-testid': 'trigger2', children: 'Trigger 2' },
                ],
                portal: { keepMounted: true },
                popup: { 'data-testid': 'popup' },
                renderContent: (payload) => `Content ${payload as number}`,
              })}
            </div>
          );
        }

        render(() => <Test />);

        const trigger1 = screen.getByTestId('trigger1');
        const trigger2 = screen.getByTestId('trigger2');

        await activateTrigger(trigger1, user);
        await waitFor(() => {
          expect(screen.getByText('Content 0')).toBeVisible();
        });

        await activateTrigger(trigger2, user);
        await waitFor(() => {
          expect(document.querySelector('[data-previous]')).not.toBe(null);
        });
        await waitFor(() => {
          expect(document.querySelector('[data-previous]')).toBe(null);
        });

        setOpen(false);
        flush();
        // `toBeVisible` turns false once the exit animation reaches opacity 0, before the exit
        // completes, so also wait for the ending state to clear before reopening.
        await waitFor(() => {
          expect(screen.getByTestId('popup')).not.toBeVisible();
        });
        await waitFor(() => {
          expect(screen.getByTestId('popup')).not.toHaveAttribute('data-ending-style');
        });

        await activateTrigger(trigger1, user);
        await waitFor(() => {
          expect(screen.getByText('Content 0')).toBeVisible();
        });

        await activateTrigger(trigger2, user);

        let previousContainer: HTMLElement | null = null;
        await waitFor(() => {
          previousContainer = document.querySelector('[data-previous]');
          expect(previousContainer).not.toBe(null);
        });

        expect(previousContainer!.textContent).toBe('Content 0');
        // Solid: `waitFor`. The containers are swapped synchronously inside the click, so in a real
        // browser this runs before the slide-in animation's first frame, while its `from` keyframe
        // (opacity 0) applies.
        await waitFor(() => {
          expect(screen.getByText('Content 1')).toBeVisible();
        });
      });

      it('shows the latest content after rapid trigger changes', async () => {
        const user = userEvent.setup();
        useMorphStyles('0.2s');
        render(() => (
          <div>
            {createComponent({
              triggers: [
                { payload: 1, 'data-testid': 'trigger1', children: 'Trigger 1' },
                { payload: 2, 'data-testid': 'trigger2', children: 'Trigger 2' },
                { payload: 3, 'data-testid': 'trigger3', children: 'Trigger 3' },
              ],
              renderContent: (payload) => `Content ${payload as number}`,
            })}
          </div>
        ));

        const trigger1 = screen.getByTestId('trigger1');

        await activateTrigger(trigger1, user);
        await activateTrigger(screen.getByTestId('trigger2'), user);
        await activateTrigger(screen.getByTestId('trigger3'), user);
        await activateTrigger(trigger1, user);

        const content = await screen.findByText('Content 1');
        await waitFor(() => {
          expect(content).toBeVisible();
        });
      });

      it('keeps the latest transition active during rapid trigger changes', async () => {
        const user = userEvent.setup();
        useMorphStyles('10s');
        render(() => (
          <div>
            {createComponent({
              triggers: [
                { payload: 1, 'data-testid': 'trigger1', children: 'Trigger 1' },
                { payload: 2, 'data-testid': 'trigger2', children: 'Trigger 2' },
                { payload: 3, 'data-testid': 'trigger3', children: 'Trigger 3' },
              ],
              viewport: { 'data-testid': 'viewport' },
              renderContent: (payload) => `Content ${payload as number}`,
            })}
          </div>
        ));

        await activateTrigger(screen.getByTestId('trigger1'), user);
        await waitFor(() => {
          expect(screen.getByText('Content 1')).toBeVisible();
        });
        await activateTrigger(screen.getByTestId('trigger2'), user);

        await waitFor(() => {
          expect(
            screen.getByText('Content 2').closest('[data-current]')?.getAnimations(),
          ).toHaveLength(1);
        });
        // Allow `useAnimationsFinished` to begin waiting before replacing the current container.
        await waitSingleFrame();

        await activateTrigger(screen.getByTestId('trigger3'), user);
        await waitSingleFrame();

        const currentContainer = screen.getByText('Content 3').closest('[data-current]');
        expect(currentContainer?.getAnimations()).toHaveLength(1);
        expect(screen.getByTestId('viewport')).toHaveAttribute('data-transitioning', '');
        expect(document.querySelector('[data-previous]')).toHaveTextContent('Content 2');

        // A frame after the switch, the containers move from starting to ending styles.
        await waitFor(() => {
          expect(document.querySelector('[data-previous]')).toHaveAttribute(
            'data-ending-style',
            '',
          );
        });
        expect(screen.getByText('Content 3').closest('[data-current]')).not.toHaveAttribute(
          'data-starting-style',
        );
      });

      it('cleans up the transition when a lagging payload remounts the current container', async () => {
        const user = userEvent.setup();
        useMorphStyles('10s');
        const [payload2, setPayload2] = createSignal<string | undefined>(undefined);

        function Test() {
          return (
            <div>
              {createComponent({
                triggers: [
                  {
                    'data-testid': 'trigger1',
                    ...getTriggerStyle({ top: 10, left: 10 }),
                    children: 'Trigger 1',
                  },
                  {
                    // Solid: a getter, so the trigger is updated rather than remounted.
                    get payload() {
                      return payload2();
                    },
                    'data-testid': 'trigger2',
                    ...getTriggerStyle({ top: 100, left: 200 }),
                    children: 'Trigger 2',
                  },
                ],
                viewport: { 'data-testid': 'viewport' },
                renderContent: (payload) => `Content ${String(payload)}`,
              })}
            </div>
          );
        }

        render(() => <Test />);

        await activateTrigger(screen.getByTestId('trigger1'), user);
        await waitFor(() => {
          expect(document.querySelector('[data-current]')).not.toBe(null);
        });

        await activateTrigger(screen.getByTestId('trigger2'), user);

        // The morph is in progress: the previous snapshot exists and both containers
        // are running their (long) transitions.
        await waitFor(() => {
          expect(document.querySelector('[data-previous]')).not.toBe(null);
        });
        await waitFor(() => {
          expect(
            document.querySelector('[data-previous]')?.getAnimations().length,
          ).toBeGreaterThanOrEqual(1);
        });
        await waitFor(() => {
          expect(
            document.querySelector('[data-current]')?.getAnimations().length,
          ).toBeGreaterThanOrEqual(1);
        });

        // Allow `useAnimationsFinished` to begin waiting before the container is replaced.
        await waitSingleFrame();
        await waitSingleFrame();

        const containerBeforePayload = document.querySelector('[data-current]');

        // The payload for the already-active trigger arrives a render later, which
        // bumps the content key and remounts the current container mid-morph.
        setPayload2('ready');
        flush();

        await waitFor(() => {
          expect(document.querySelector('[data-current]')).not.toBe(containerBeforePayload);
        });
        expect(document.querySelector('[data-current]')!.textContent).toBe('Content ready');

        // The remounted container must restart its entry transition, otherwise the
        // cleanup watcher finds nothing to await and truncates the exit transition.
        await waitFor(() => {
          expect(
            document.querySelector('[data-current]')?.getAnimations().length,
          ).toBeGreaterThanOrEqual(1);
        });

        // The previous container's exit transition is still running, so it must not
        // have been torn down in the frames right after the remount.
        await waitSingleFrame();
        await waitSingleFrame();
        await waitSingleFrame();
        await waitSingleFrame();
        expect(document.querySelector('[data-previous]')).not.toBe(null);

        // Finish the live animations so the cleanup watcher can settle.
        await waitFor(async () => {
          document.querySelectorAll('[data-previous], [data-current]').forEach((element) => {
            element.getAnimations().forEach((animation) => animation.finish());
          });
          await Promise.resolve();
          flush();
          expect(document.querySelector('[data-previous]')).toBe(null);
        });

        await waitFor(() => {
          expect(screen.getByTestId('viewport')).not.toHaveAttribute('data-transitioning');
        });
      });
    });
  });
}

/**
 * `data-activation-direction` is a space-separated token list matched with `~=` selectors, so
 * compare its tokens rather than the exact string.
 */
function getActivationDirectionTokens(viewport: HTMLElement) {
  return (viewport.getAttribute('data-activation-direction') ?? '').split(' ').filter(Boolean);
}

interface TriggerPosition {
  top: number;
  left: number;
}

/**
 * Solid: returns the trigger's style plus a `ref` that stubs its layout box at that position
 * (jsdom has no layout).
 */
function getTriggerStyle({ top, left }: TriggerPosition) {
  return {
    style: {
      position: 'absolute',
      top: `${top}px`,
      left: `${left}px`,
      width: '100px',
      height: '50px',
    } satisfies JSX.CSSProperties,
    ref: (element: Element) => {
      const read = () => DOMRect.fromRect({ x: left, y: top, width: 100, height: 50 });
      Object.defineProperty(element, 'getBoundingClientRect', { configurable: true, value: read });
      Object.defineProperty(element, 'getClientRects', {
        configurable: true,
        value: () => [read()],
      });
    },
  };
}

interface AnchoringCase {
  side: Side;
  direction: 'ltr' | 'rtl';
  expected: { position?: string; top?: string; right?: string; bottom?: string; left?: string };
}

type User = ReturnType<typeof userEvent.setup>;

export interface ViewportTestConfig {
  /**
   * Returns the component tree: a Root whose children render function receives the payload,
   * one Trigger per entry in `triggers`, and Portal > Positioner > Popup > Viewport,
   * with `renderContent(payload)` as the Viewport's children.
   * Spread each `props` entry on its part. Add props the component needs to open
   * instantly on `openOn` (for example `delay={0}`).
   * Solid: render `triggers` with `<For>`, omitting `key` (see the header).
   */
  createComponent: (props: ViewportTestProps) => JSX.Element;
  /**
   * Solid: `render` from `test-utils`.
   */
  render: typeof testRender;
  /**
   * How a trigger opens the popup or switches it to that trigger.
   */
  openOn: 'click' | 'focus';
}

export interface ViewportTestProps {
  root?: {
    open?: boolean;
    defaultOpen?: boolean;
    defaultTriggerId?: string;
    onOpenChange?: (open: boolean, eventDetails: { preventUnmountOnClose(): void }) => void;
  };
  triggers: ViewportTestTriggerProps[];
  portal?: { keepMounted?: boolean; style?: JSX.CSSProperties };
  positioner?: {
    'data-testid'?: string;
    positionMethod?: 'fixed' | 'absolute';
    style?: JSX.CSSProperties;
    side?: Side;
    collisionAvoidance?: { side: 'none' };
  };
  popup?: { 'data-testid'?: string };
  viewport?: { 'data-testid'?: string };
  renderContent: (payload: unknown) => JSX.Element;
}

export interface ViewportTestTriggerProps {
  key?: string;
  id?: string;
  payload?: unknown;
  'data-testid'?: string;
  style?: JSX.CSSProperties;
  /** Solid: the suite's layout stub for a positioned trigger. */
  ref?: (element: Element) => void;
  children: JSX.Element;
}
