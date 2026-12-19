// Port of packages/react/src/preview-card/root/PreviewCardRoot.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` + `clock.tick` / `advanceReactClock` become
// `vi.advanceTimersByTime` + `flush()`, `setProps` becomes signals, and `user-event` drives the
// keyboard cases. `useRefWithInit(createHandle)` becomes a plain call (components run once).
// `popupConformanceTests` / `popupDismissConformanceTests` are ported inline below as the
// 'Popup conformance' / 'Popup dismiss conformance' blocks, for the behaviours that apply to a
// hover-opened card in jsdom.
// `toBeVisible()` checks wait for positioning: the positioner is transparent until Floating UI's
// `computePosition` settles, which takes more microtasks than `flushMicrotasks` drains here
// (upstream's `act` drains them all).
// Dropped:
// - `beforeEach(resetBrowserPointer)`: browser-only (real pointer).
// - conformance cases that need a real browser (`skipIf(isJSDOM)`: `onOpenChangeComplete` with
//   animations, exit animations), touch-tap cases (the trigger is `mouseOnly`), click/ARIA cases
//   that only apply to press-opened popups, IME composition and touch-listener cases (covered by
//   the shared `useDismiss` tests), and React commit-order cases ('trigger DOM node').
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { PreviewCard } from '..';
import { REASONS } from '../../internals/reasons';
import { CLOSE_DELAY, OPEN_DELAY } from '../utils/constants';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

function tick(ms: number) {
  vi.advanceTimersByTime(ms);
  flush();
}

function useFakeTimers() {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

type TestPreviewCardProps = {
  rootProps?: PreviewCard.Root.Props;
  triggerProps?: PreviewCard.Trigger.Props;
  portalProps?: PreviewCard.Portal.Props;
  positionerProps?: PreviewCard.Positioner.Props;
  popupProps?: PreviewCard.Popup.Props;
};

function ContainedTriggerPreviewCard(props: TestPreviewCardProps) {
  return (
    <PreviewCard.Root {...props.rootProps}>
      <PreviewCard.Trigger href="#" data-testid="trigger" {...props.triggerProps}>
        {props.triggerProps?.children ?? 'Link'}
      </PreviewCard.Trigger>
      <PreviewCard.Portal {...props.portalProps}>
        {props.portalProps?.children}
        <PreviewCard.Positioner data-testid="positioner" {...props.positionerProps}>
          <PreviewCard.Popup data-testid="popup" {...props.popupProps}>
            {props.popupProps?.children ?? 'Content'}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}

function DetachedTriggerPreviewCard(props: TestPreviewCardProps) {
  const previewCardHandle = PreviewCard.createHandle();

  return (
    <>
      <PreviewCard.Trigger
        href="#"
        data-testid="trigger"
        {...props.triggerProps}
        handle={previewCardHandle}
      >
        {props.triggerProps?.children ?? 'Link'}
      </PreviewCard.Trigger>
      <PreviewCard.Root {...props.rootProps} handle={previewCardHandle}>
        <PreviewCard.Portal {...props.portalProps}>
          {props.portalProps?.children}
          <PreviewCard.Positioner data-testid="positioner" {...props.positionerProps}>
            <PreviewCard.Popup data-testid="popup" {...props.popupProps}>
              {props.popupProps?.children ?? 'Content'}
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    </>
  );
}

function MultipleDetachedTriggersPreviewCard(props: TestPreviewCardProps) {
  const previewCardHandle = PreviewCard.createHandle();

  return (
    <>
      <PreviewCard.Trigger
        href="#"
        data-testid="trigger"
        // WORKAROUND(shared bug): a spread on the first trigger makes its registration effect re-run
        // after the second trigger's when the Root attaches, so the second one claims the
        // `defaultOpen` card (upstream claims in tree order). Pass the props one by one instead.
        delay={props.triggerProps?.delay}
        closeDelay={props.triggerProps?.closeDelay}
        handle={previewCardHandle}
      >
        {props.triggerProps?.children ?? 'Link'}
      </PreviewCard.Trigger>
      <PreviewCard.Trigger href="#" data-testid="trigger-2" handle={previewCardHandle}>
        Another link
      </PreviewCard.Trigger>

      <PreviewCard.Root {...props.rootProps} handle={previewCardHandle}>
        <PreviewCard.Portal {...props.portalProps}>
          {props.portalProps?.children}
          <PreviewCard.Positioner data-testid="positioner" {...props.positionerProps}>
            <PreviewCard.Popup data-testid="popup" {...props.popupProps}>
              {props.popupProps?.children ?? 'Content'}
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    </>
  );
}

function hoverOpen(trigger: HTMLElement) {
  fireEvent.mouseEnter(trigger);
  fireEvent.mouseMove(trigger);
}

describe('<PreviewCard.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('keeps the payload while a controlled reopen moves to another trigger', async () => {
    const handle = PreviewCard.createHandle<string>();
    const payloads: Array<string | undefined> = [];
    const [state, setState] = createSignal<{ open: boolean; triggerId: string | null }>({
      open: true,
      triggerId: 'first',
    });

    function App() {
      return (
        <>
          <PreviewCard.Trigger handle={handle} id="first" payload="First">
            First
          </PreviewCard.Trigger>
          <PreviewCard.Trigger handle={handle} id="second" payload="Second">
            Second
          </PreviewCard.Trigger>
          <PreviewCard.Root handle={handle} open={state().open} triggerId={state().triggerId}>
            {(arg: { payload: string | undefined }) => {
              function renderPayload() {
                payloads.push(arg.payload);
                return arg.payload;
              }
              return (
                <PreviewCard.Portal>
                  <PreviewCard.Positioner>
                    <PreviewCard.Popup>{renderPayload()}</PreviewCard.Popup>
                  </PreviewCard.Positioner>
                </PreviewCard.Portal>
              );
            }}
          </PreviewCard.Root>
        </>
      );
    }

    render(() => <App />);
    setState({ open: false, triggerId: null });
    flush();
    await flushMicrotasks();

    payloads.length = 0;
    setState({ open: true, triggerId: 'second' });
    flush();
    await flushMicrotasks();

    expect(payloads).not.toContain(undefined);
    expect(payloads.at(-1)).toBe('Second');
  });

  // Ported from `popupConformanceTests(popupConfig)` (test/popupConformanceTests.tsx).
  describe('Popup conformance', () => {
    type ConformanceProps = {
      root?: PreviewCard.Root.Props;
      trigger?: PreviewCard.Trigger.Props;
    };

    function ConformanceCard(props: ConformanceProps) {
      return (
        <PreviewCard.Root {...props.root}>
          <PreviewCard.Trigger href="#" data-testid="trigger" delay={0} {...props.trigger}>
            Link
          </PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup data-testid="popup">Content</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      );
    }

    const getPopup = () => screen.queryByTestId('popup');
    const getTrigger = () => screen.getByTestId('trigger');
    const expectPopupClosed = () => expect(getPopup()).toBe(null);

    function enterWithMouse(element: HTMLElement) {
      fireEvent.pointerEnter(element, { pointerType: 'mouse' });
      fireEvent.mouseEnter(element);
      fireEvent.mouseMove(element);
    }

    async function openWithTrigger() {
      enterWithMouse(getTrigger());
      await flushMicrotasks();
    }

    async function wait(ms: number) {
      await new Promise((resolve) => {
        setTimeout(resolve, ms);
      });
      flush();
    }

    describe('controlled mode', () => {
      it('opens the popup with the `open` prop', async () => {
        const [open, setOpen] = createSignal(false);
        render(() => (
          <ConformanceCard
            root={{
              get open() {
                return open();
              },
            }}
          />
        ));
        expect(getPopup()).toBe(null);

        setOpen(true);
        flush();
        expect(getPopup()).not.toBe(null);
      });

      it('reports every close request while `open={true}` keeps the popup open', async () => {
        const handleOpenChange = vi.fn();
        const user = userEvent.setup();
        render(() => <ConformanceCard root={{ open: true, onOpenChange: handleOpenChange }} />);

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).not.toBe(null);
        await user.keyboard('[Escape]');

        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledTimes(2);
        });
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          2,
          false,
          expect.objectContaining({ reason: REASONS.escapeKey }),
        );
      });
    });

    describe('prop: defaultOpen', () => {
      it('opens initially and remains uncontrolled', async () => {
        const user = userEvent.setup();
        render(() => <ConformanceCard root={{ defaultOpen: true }} />);
        expect(getPopup()).not.toBe(null);

        await user.keyboard('[Escape]');
        await waitFor(expectPopupClosed);
      });

      it('is ignored when `open={false}` is passed', async () => {
        render(() => <ConformanceCard root={{ defaultOpen: true, open: false }} />);
        expect(getPopup()).toBe(null);
      });

      it('is ignored when `open={true}` is passed, so Escape cannot close', async () => {
        const user = userEvent.setup();
        render(() => <ConformanceCard root={{ defaultOpen: true, open: true }} />);
        expect(getPopup()).not.toBe(null);

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).not.toBe(null);
      });
    });

    describe('prop: onOpenChange', () => {
      it('is called with the new open state and the change details', async () => {
        const handleOpenChange = vi.fn();
        const user = userEvent.setup();
        render(() => <ConformanceCard root={{ onOpenChange: handleOpenChange }} />);
        expect(handleOpenChange).not.toHaveBeenCalled();

        await openWithTrigger();
        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledTimes(1);
        });
        await waitFor(() => {
          expect(getPopup()).toBeVisible();
        });
        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          true,
          expect.objectContaining({
            reason: REASONS.triggerHover,
            trigger: getTrigger(),
          }),
        );

        await user.keyboard('[Escape]');
        await waitFor(expectPopupClosed);
        expect(handleOpenChange).toHaveBeenCalledTimes(2);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          2,
          false,
          expect.objectContaining({
            reason: REASONS.escapeKey,
            trigger: getTrigger(),
          }),
        );
      });

      it('keeps the popup closed when the open change is canceled', async () => {
        const handleOpenChange = vi.fn(
          (nextOpen: boolean, eventDetails: PreviewCard.Root.ChangeEventDetails) => {
            if (nextOpen) {
              eventDetails.cancel();
            }
          },
        );
        render(() => <ConformanceCard root={{ onOpenChange: handleOpenChange }} />);

        await openWithTrigger();
        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledTimes(1);
        });
        await flushMicrotasks();

        // The open request was made, so a missing popup proves `cancel()` prevented it.
        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          true,
          expect.objectContaining({ reason: REASONS.triggerHover }),
        );
        expectPopupClosed();
        expect(getTrigger()).not.toHaveAttribute('data-popup-open');
      });

      it('is not called when the `close` action is called while closed', async () => {
        const handleOpenChange = vi.fn();
        const actionsRef: { current: PreviewCard.Root.Actions | null } = { current: null };
        render(() => <ConformanceCard root={{ actionsRef, onOpenChange: handleOpenChange }} />);

        actionsRef.current!.close();
        flush();

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(getTrigger()).not.toHaveAttribute('data-popup-open');
      });

      it('is not called when the `close` action is called after the `open` prop opened and closed the popup', async () => {
        const handleOpenChange = vi.fn();
        const actionsRef: { current: PreviewCard.Root.Actions | null } = { current: null };
        const [open, setOpen] = createSignal(false);
        render(() => (
          <ConformanceCard
            root={{
              actionsRef,
              onOpenChange: handleOpenChange,
              get open() {
                return open();
              },
            }}
          />
        ));

        // The parent ignores this open, so it stays recorded as a pending request until the prop
        // opens and closes the popup.
        await openWithTrigger();
        await waitFor(() => {
          expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
        });
        setOpen(true);
        flush();
        setOpen(false);
        flush();
        await waitFor(expectPopupClosed);
        handleOpenChange.mockClear();

        actionsRef.current!.close();
        flush();

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(getTrigger()).not.toHaveAttribute('data-popup-open');
      });

      it('is called when the `close` action is called while open', async () => {
        const handleOpenChange = vi.fn();
        const actionsRef: { current: PreviewCard.Root.Actions | null } = { current: null };
        render(() => (
          <ConformanceCard
            root={{ actionsRef, defaultOpen: true, onOpenChange: handleOpenChange }}
          />
        ));
        expect(getPopup()).not.toBe(null);

        actionsRef.current!.close();
        flush();

        expect(handleOpenChange).toHaveBeenCalledTimes(1);
        expect(handleOpenChange).toHaveBeenNthCalledWith(
          1,
          false,
          expect.objectContaining({ reason: REASONS.imperativeAction }),
        );
        await waitFor(expectPopupClosed);
      });

      it('cancels a pending hover open when the `close` action is called', async () => {
        const handleOpenChange = vi.fn();
        const actionsRef: { current: PreviewCard.Root.Actions | null } = { current: null };
        render(() => (
          <ConformanceCard
            root={{ actionsRef, onOpenChange: handleOpenChange }}
            trigger={{ delay: 100 }}
          />
        ));

        enterWithMouse(getTrigger());
        actionsRef.current!.close();
        await wait(200);

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(getPopup()).toBe(null);
      });

      it('cancels a pending hover open when the `close` action is called while the popup is still mounted', async () => {
        const handleOpenChange = vi.fn(
          (nextOpen: boolean, eventDetails: PreviewCard.Root.ChangeEventDetails) => {
            if (!nextOpen) {
              eventDetails.preventUnmountOnClose();
            }
          },
        );
        const actionsRef: { current: PreviewCard.Root.Actions | null } = { current: null };
        const user = userEvent.setup();
        render(() => (
          <ConformanceCard
            root={{ actionsRef, defaultOpen: true, onOpenChange: handleOpenChange }}
            trigger={{ delay: 100 }}
          />
        ));

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).not.toBe(null);
        expect(getPopup()).not.toHaveAttribute('data-open');
        handleOpenChange.mockClear();

        enterWithMouse(getTrigger());
        actionsRef.current!.close();
        await wait(200);

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(getPopup()).not.toHaveAttribute('data-open');
      });

      it('reopens a popup that is still mounted once the hover delay ends without a `close` action', async () => {
        const handleOpenChange = vi.fn(
          (nextOpen: boolean, eventDetails: PreviewCard.Root.ChangeEventDetails) => {
            if (!nextOpen) {
              eventDetails.preventUnmountOnClose();
            }
          },
        );
        const user = userEvent.setup();
        render(() => (
          <ConformanceCard
            root={{ defaultOpen: true, onOpenChange: handleOpenChange }}
            trigger={{ delay: 100 }}
          />
        ));

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).not.toBe(null);
        expect(getPopup()).not.toHaveAttribute('data-open');
        handleOpenChange.mockClear();

        enterWithMouse(getTrigger());
        await wait(200);

        expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
        expect(getPopup()).toHaveAttribute('data-open');
      });

      it('is not called when the pointer leaves the trigger before the hover delay ends', async () => {
        const handleOpenChange = vi.fn();
        render(() => (
          <ConformanceCard root={{ onOpenChange: handleOpenChange }} trigger={{ delay: 100 }} />
        ));
        const trigger = getTrigger();

        enterWithMouse(trigger);
        fireEvent.mouseLeave(trigger);
        await wait(200);

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(getPopup()).toBe(null);
      });

      it('opens once the hover delay ends without a `close` action', async () => {
        const handleOpenChange = vi.fn();
        render(() => (
          <ConformanceCard root={{ onOpenChange: handleOpenChange }} trigger={{ delay: 100 }} />
        ));

        enterWithMouse(getTrigger());
        await wait(200);

        expect(handleOpenChange).toHaveBeenCalledWith(true, expect.anything());
        expect(getPopup()).not.toBe(null);
      });

      it('closes normally after a canceled close that asked to keep the popup mounted', async () => {
        let closeCount = 0;
        const handleOpenChange = vi.fn(
          (nextOpen: boolean, eventDetails: PreviewCard.Root.ChangeEventDetails) => {
            if (!nextOpen) {
              closeCount += 1;
              if (closeCount === 1) {
                eventDetails.preventUnmountOnClose();
                eventDetails.cancel();
              }
            }
          },
        );
        const handleOpenChangeComplete = vi.fn();
        const user = userEvent.setup();
        render(() => (
          <ConformanceCard
            root={{
              defaultOpen: true,
              onOpenChange: handleOpenChange,
              onOpenChangeComplete: handleOpenChangeComplete,
            }}
          />
        ));

        await user.keyboard('[Escape]');
        await flushMicrotasks();
        expect(getPopup()).not.toBe(null);

        await user.keyboard('[Escape]');
        await waitFor(() => {
          expect(closeCount).toBe(2);
        });
        await waitFor(expectPopupClosed);
        await waitFor(() => {
          expect(handleOpenChangeComplete).toHaveBeenCalledWith(false);
        });
      });
    });

    describe('prop: onOpenChangeComplete without animations', () => {
      // Solid: there are no commits to count, so this checks that the open completes once the
      // popup is mounted.
      it('is called on open in the commit that mounts the popup', async () => {
        const [open, setOpen] = createSignal(false);
        let popupMountedOnComplete: boolean | null = null;
        const onOpenChangeComplete = (nextOpen: boolean) => {
          if (nextOpen) {
            popupMountedOnComplete = getPopup() !== null;
          }
        };
        render(() => (
          <ConformanceCard
            root={{
              get open() {
                return open();
              },
              onOpenChangeComplete,
            }}
          />
        ));
        setOpen(true);
        flush();
        await waitFor(() => {
          expect(popupMountedOnComplete).not.toBe(null);
        });

        expect(popupMountedOnComplete).toBe(true);
      });
    });
  });

  // Ported from `popupDismissConformanceTests({ ...popupConfig, outsidePressEvent: { mouse:
  // 'sloppy', touch: 'sloppy' } })` (test/popupDismissConformanceTests.tsx).
  describe('Popup dismiss conformance', () => {
    function renderOpen(
      root: { onOpenChange?: PreviewCard.Root.Props['onOpenChange'] } = {},
    ) {
      const onOpenChange = vi.fn<NonNullable<PreviewCard.Root.Props['onOpenChange']>>(
        (open, eventDetails) => {
          root.onOpenChange?.(open, eventDetails);
        },
      );
      render(() => (
        <div>
          <PreviewCard.Root defaultOpen onOpenChange={onOpenChange}>
            <PreviewCard.Trigger href="#" data-testid="trigger">
              Link
            </PreviewCard.Trigger>
            <PreviewCard.Portal>
              <PreviewCard.Positioner>
                <PreviewCard.Popup data-testid="popup">Content</PreviewCard.Popup>
              </PreviewCard.Positioner>
            </PreviewCard.Portal>
          </PreviewCard.Root>
          {/* Not focusable, so pressing it doesn't move focus out of the popup. */}
          <div data-testid="outside" style={{ 'overflow-y': 'auto' }}>
            Outside
          </div>
        </div>
      ));
      expect(getPopup()).not.toBe(null);
      return { onOpenChange };
    }

    const getPopup = () => screen.queryByTestId('popup');
    const getOutsideTarget = () => screen.getByTestId('outside');
    const expectPopupClosed = () => expect(getPopup()).toBe(null);

    const expectClosedWith = (onOpenChange: ReturnType<typeof vi.fn>, reason: string) => {
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenCalledWith(false, expect.objectContaining({ reason }));
    };

    const pressEscape = () =>
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape',
      });

    describe('Escape key', () => {
      it('prevents the default action of the Escape key that closes it', async () => {
        const { onOpenChange } = renderOpen();

        const notCanceled = pressEscape();

        expect(notCanceled).toBe(false);
        expectClosedWith(onOpenChange, REASONS.escapeKey);
        await waitFor(expectPopupClosed);
      });

      it('passes the Escape keydown to onOpenChange', async () => {
        const { onOpenChange } = renderOpen();
        const event = new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        });

        fireEvent(document.activeElement ?? document.body, event);

        expectClosedWith(onOpenChange, REASONS.escapeKey);
        expect(onOpenChange.mock.calls[0][1].event).toBe(event);
      });

      it('keeps the default action of an Escape key whose close is canceled', async () => {
        const { onOpenChange } = renderOpen({
          onOpenChange: (open, eventDetails) => eventDetails.cancel(),
        });

        const notCanceled = pressEscape();
        await flushMicrotasks();

        expectClosedWith(onOpenChange, REASONS.escapeKey);
        expect(notCanceled).toBe(true);
        expect(getPopup()).not.toBe(null);
      });
    });

    describe('outside press', () => {
      function pressMouse(target: Element) {
        fireEvent.pointerDown(target, { pointerType: 'mouse', button: 0 });
        fireEvent.mouseDown(target);
      }

      function clickMouse(target: Element) {
        pressMouse(target);
        fireEvent.pointerUp(target, { pointerType: 'mouse' });
        fireEvent.mouseUp(target);
        fireEvent.click(target, { detail: 1 });
      }

      it('closes on an outside click', async () => {
        const user = userEvent.setup();
        const { onOpenChange } = renderOpen();

        await user.click(getOutsideTarget());
        flush();

        expectClosedWith(onOpenChange, REASONS.outsidePress);
      });

      it('stays open on a click inside the popup', async () => {
        const { onOpenChange } = renderOpen();

        clickMouse(getPopup()!);
        await flushMicrotasks();

        expect(onOpenChange).not.toHaveBeenCalled();
        expect(getPopup()).not.toBe(null);
      });

      it('closes on an outside press that a listener on its target stops', async () => {
        const { onOpenChange } = renderOpen();
        const outside = getOutsideTarget();
        const stop = (event: Event) => event.stopPropagation();
        ['pointerdown', 'mousedown', 'click'].forEach((type) => {
          outside.addEventListener(type, stop);
        });

        clickMouse(outside);

        expectClosedWith(onOpenChange, REASONS.outsidePress);
      });
    });
  });

  describe('data-instant', () => {
    function setupKeepMountedCard() {
      render(() => (
        <PreviewCard.Root>
          <PreviewCard.Trigger href="#" delay={0}>
            Link
          </PreviewCard.Trigger>
          <PreviewCard.Portal keepMounted>
            <PreviewCard.Positioner>
              <PreviewCard.Popup data-testid="popup">Content</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
      return screen.getByRole('link', { name: 'Link' });
    }

    it('is focus when the card opens from trigger focus', async () => {
      const trigger = setupKeepMountedCard();
      expect(screen.getByTestId('popup')).not.toHaveAttribute('data-instant');

      trigger.focus();
      flush();

      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'focus');
    });

    it('is dismiss when Escape closes the card', async () => {
      const trigger = setupKeepMountedCard();
      trigger.focus();
      flush();
      await waitFor(() => {
        expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
      });

      fireEvent.keyDown(trigger, { key: 'Escape' });

      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toHaveAttribute('data-open');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-instant', 'dismiss');
    });
  });

  describe.each([
    { name: 'contained triggers', Component: ContainedTriggerPreviewCard },
    { name: 'detached triggers', Component: DetachedTriggerPreviewCard },
    { name: 'multiple detached triggers', Component: MultipleDetachedTriggersPreviewCard },
  ])('when using $name', ({ Component: TestPreviewCard }) => {
    describe('uncontrolled open', () => {
      useFakeTimers();

      it('should open when the trigger is hovered', async () => {
        render(() => <TestPreviewCard />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
      });

      it('should close when the trigger is unhovered', async () => {
        render(() => <TestPreviewCard />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);

        await flushMicrotasks();

        fireEvent.mouseLeave(trigger);

        await flushMicrotasks();

        tick(CLOSE_DELAY);

        expect(screen.queryByText('Content')).toBe(null);
      });

      it('should open when the trigger is focused', async () => {
        render(() => <TestPreviewCard />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        trigger.focus();
        flush();

        tick(OPEN_DELAY);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
      });

      it('should close when the trigger is blurred', async () => {
        render(() => <TestPreviewCard />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        trigger.focus();
        flush();
        tick(OPEN_DELAY);
        await flushMicrotasks();

        trigger.blur();
        flush();
        tick(CLOSE_DELAY);

        expect(screen.queryByText('Content')).toBe(null);
      });
    });

    describe('prop: onOpenChange', () => {
      useFakeTimers();

      it('should call onOpenChange when the open state changes', async () => {
        const handleChange = vi.fn();

        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <TestPreviewCard
              rootProps={{
                get open() {
                  return open();
                },
                onOpenChange: (nextOpen) => {
                  handleChange(open());
                  setOpen(nextOpen);
                },
              }}
            />
          );
        }

        render(() => <App />);

        expect(screen.queryByText('Content')).toBe(null);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);

        fireEvent.mouseLeave(trigger);

        await flushMicrotasks();

        tick(CLOSE_DELAY);

        expect(screen.queryByText('Content')).toBe(null);
        expect(handleChange.mock.calls.length).toBe(2);
        expect(handleChange.mock.calls[0][0]).toBe(false);
        expect(handleChange.mock.calls[1][0]).toBe(true);
      });

      it('does not close after hovering out of a popup opened externally', async () => {
        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <>
              <button type="button" onClick={() => setOpen(true)}>
                Show
              </button>
              <TestPreviewCard
                rootProps={{
                  get open() {
                    return open();
                  },
                  onOpenChange: setOpen,
                }}
              />
            </>
          );
        }

        render(() => <App />);

        fireEvent.click(screen.getByRole('button', { name: 'Show' }));

        expect(screen.queryByText('Content')).not.toBe(null);

        const positioner = screen.getByTestId('positioner');

        fireEvent.mouseEnter(positioner);
        fireEvent.mouseLeave(positioner);

        await flushMicrotasks();

        tick(CLOSE_DELAY);

        await flushMicrotasks();

        expect(screen.queryByText('Content')).not.toBe(null);
      });

      it('closes after hovering out of a popup opened by its trigger', async () => {
        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <TestPreviewCard
              rootProps={{
                get open() {
                  return open();
                },
                onOpenChange: setOpen,
              }}
            />
          );
        }

        render(() => <App />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);
        await flushMicrotasks();

        expect(screen.queryByText('Content')).not.toBe(null);

        const positioner = screen.getByTestId('positioner');

        fireEvent.mouseEnter(positioner);
        fireEvent.mouseLeave(positioner);

        await flushMicrotasks();

        tick(CLOSE_DELAY);
        await flushMicrotasks();

        expect(screen.queryByText('Content')).toBe(null);
      });

      it('does not call onOpenChange again when the trigger is re-hovered while open', async () => {
        const handleChange = vi.fn();

        function App() {
          const [open, setOpen] = createSignal(false);

          return (
            <TestPreviewCard
              rootProps={{
                get open() {
                  return open();
                },
                onOpenChange: (nextOpen) => {
                  handleChange(open());
                  setOpen(nextOpen);
                },
              }}
            />
          );
        }

        render(() => <App />);

        expect(screen.queryByText('Content')).toBe(null);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
        expect(handleChange).toHaveBeenCalledTimes(1);

        // Leave and re-enter before the close delay runs out: the card stays open.
        fireEvent.mouseLeave(trigger);
        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);
        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
        expect(handleChange).toHaveBeenCalledTimes(1);
        expect(handleChange).toHaveBeenNthCalledWith(1, false);
      });
    });

    describe('prop: defaultOpen', () => {
      useFakeTimers();

      it('closes when the trigger is unhovered after opening by default', async () => {
        render(() => (
          <TestPreviewCard
            rootProps={{
              defaultOpen: true,
            }}
          />
        ));

        expect(screen.getByText('Content')).not.toBe(null);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.mouseLeave(trigger);

        await flushMicrotasks();

        tick(CLOSE_DELAY);

        expect(screen.queryByText('Content')).toBe(null);
      });

      it('does not close after hovering out of a popup opened without trigger hover', async () => {
        render(() => (
          <TestPreviewCard
            rootProps={{
              defaultOpen: true,
            }}
          />
        ));

        expect(screen.getByText('Content')).not.toBe(null);

        const positioner = screen.getByTestId('positioner');

        fireEvent.mouseEnter(positioner);
        fireEvent.mouseLeave(positioner);

        await flushMicrotasks();

        tick(CLOSE_DELAY);
        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
      });
    });

    describe('prop: delay', () => {
      useFakeTimers();

      it('should open after delay with rest type by default', async () => {
        render(() => <TestPreviewCard triggerProps={{ delay: 100 }} />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        await flushMicrotasks();

        expect(screen.queryByText('Content')).toBe(null);

        tick(100);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
      });
    });

    describe('prop: closeDelay', () => {
      useFakeTimers();

      it('should close after delay', async () => {
        render(() => <TestPreviewCard triggerProps={{ closeDelay: 100 }} />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(OPEN_DELAY);

        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);

        fireEvent.mouseLeave(trigger);

        expect(screen.getByText('Content')).not.toBe(null);

        tick(100);

        expect(screen.queryByText('Content')).toBe(null);
      });
    });

    describe('dismissal', () => {
      useFakeTimers();

      it('reopens on hover after Escape closes it', async () => {
        render(() => <TestPreviewCard triggerProps={{ delay: 100 }} />);

        const trigger = screen.getByRole('link', { name: 'Link' });

        fireEvent.pointerDown(trigger, { pointerType: 'mouse' });
        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(100);
        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);

        fireEvent.keyDown(document.body, { key: 'Escape' });
        await flushMicrotasks();

        expect(screen.queryByText('Content')).toBe(null);

        // Re-enter with mouse events only. A fresh pointerenter can be missed
        // after the click-driven close, but hover should still work.
        fireEvent.mouseEnter(trigger);
        fireEvent.mouseMove(trigger);

        tick(100);
        await flushMicrotasks();

        expect(screen.getByText('Content')).not.toBe(null);
      });
    });

    describe('prop: actionsRef', () => {
      it('unmounts the preview card when the `unmount` method is called', async () => {
        const actionsRef = {
          current: {
            unmount: vi.fn(),
            close: vi.fn(),
          },
        };

        render(() => (
          <TestPreviewCard
            rootProps={{
              actionsRef,
              onOpenChange: (open, details) => {
                details.preventUnmountOnClose();
              },
            }}
            triggerProps={{
              delay: 0,
              closeDelay: 0,
            }}
          />
        ));

        const trigger = screen.getByRole('link', { name: 'Link' });
        hoverOpen(trigger);

        await waitFor(() => {
          expect(screen.queryByTestId('positioner')).not.toBe(null);
        });

        fireEvent.mouseLeave(trigger);

        await waitFor(() => {
          expect(screen.queryByTestId('positioner')).not.toBe(null);
        });

        actionsRef.current.unmount();
        flush();

        await waitFor(() => {
          expect(screen.queryByTestId('positioner')).toBe(null);
        });
      });

      it('closes the preview card when the `close` method is called', async () => {
        const onOpenChange = vi.fn();
        const actionsRef: { current: PreviewCard.Root.Actions | null } = { current: null };

        render(() => (
          <TestPreviewCard rootProps={{ actionsRef, onOpenChange }} triggerProps={{ delay: 0 }} />
        ));

        const trigger = screen.getByRole('link', { name: 'Link' });
        hoverOpen(trigger);

        await waitFor(() => {
          expect(screen.queryByTestId('popup')).not.toBe(null);
        });

        actionsRef.current?.close();
        flush();

        await waitFor(() => {
          expect(screen.queryByTestId('positioner')).toBe(null);
        });

        expect(trigger).not.toHaveAttribute('data-popup-open');
        expect(onOpenChange).toHaveBeenLastCalledWith(
          false,
          expect.objectContaining({ reason: REASONS.imperativeAction }),
        );
      });
    });
  });

  describe('nested preview card interactions', () => {
    it('keeps the parent preview card open when clicking nested trigger', async () => {
      function Test() {
        return (
          <PreviewCard.Root defaultOpen>
            <PreviewCard.Trigger href="#">Parent</PreviewCard.Trigger>
            <PreviewCard.Portal>
              <PreviewCard.Positioner>
                <PreviewCard.Popup data-testid="parent-popup">
                  <PreviewCard.Root>
                    <PreviewCard.Trigger href="#">Child</PreviewCard.Trigger>
                    <PreviewCard.Portal>
                      <PreviewCard.Positioner>
                        <PreviewCard.Popup data-testid="child-popup">
                          Child content
                        </PreviewCard.Popup>
                      </PreviewCard.Positioner>
                    </PreviewCard.Portal>
                  </PreviewCard.Root>
                </PreviewCard.Popup>
              </PreviewCard.Positioner>
            </PreviewCard.Portal>
          </PreviewCard.Root>
        );
      }

      render(() => <Test />);

      expect(screen.queryByTestId('parent-popup')).not.toBe(null);

      const childTrigger = screen.getByRole('link', { name: 'Child' });

      fireEvent.click(childTrigger);

      await flushMicrotasks();

      // Parent popup should still be open after clicking the child trigger
      expect(screen.queryByTestId('parent-popup')).not.toBe(null);
    });

    it('keeps the parent preview card open when press starts in nested popup and ends outside', async () => {
      function Test() {
        return (
          <div>
            <button type="button" data-testid="outside">
              Outside
            </button>

            <PreviewCard.Root defaultOpen>
              <PreviewCard.Trigger href="#">Parent</PreviewCard.Trigger>
              <PreviewCard.Portal>
                <PreviewCard.Positioner>
                  <PreviewCard.Popup data-testid="parent-popup">
                    <PreviewCard.Root defaultOpen>
                      <PreviewCard.Trigger href="#">Child</PreviewCard.Trigger>
                      <PreviewCard.Portal>
                        <PreviewCard.Positioner>
                          <PreviewCard.Popup data-testid="child-popup">
                            Child content
                          </PreviewCard.Popup>
                        </PreviewCard.Positioner>
                      </PreviewCard.Portal>
                    </PreviewCard.Root>
                  </PreviewCard.Popup>
                </PreviewCard.Positioner>
              </PreviewCard.Portal>
            </PreviewCard.Root>
          </div>
        );
      }

      render(() => <Test />);

      expect(screen.queryByTestId('parent-popup')).not.toBe(null);
      expect(screen.queryByTestId('child-popup')).not.toBe(null);

      const childPopup = screen.getByTestId('child-popup');
      const outside = screen.getByTestId('outside');

      fireEvent.pointerDown(childPopup, { pointerType: 'mouse', button: 0 });
      fireEvent.click(outside);

      await waitFor(() => {
        expect(screen.queryByTestId('parent-popup')).not.toBe(null);
      });
      expect(screen.queryByTestId('child-popup')).not.toBe(null);
    });

    it('keeps the parent preview card open when hovering nested trigger', async () => {
      function Test() {
        return (
          <PreviewCard.Root defaultOpen>
            <PreviewCard.Trigger href="#">Parent</PreviewCard.Trigger>
            <PreviewCard.Portal>
              <PreviewCard.Positioner data-testid="parent-positioner">
                <PreviewCard.Popup data-testid="parent-popup">
                  <div>Parent content</div>
                  <PreviewCard.Root>
                    <PreviewCard.Trigger href="#" data-testid="child-trigger">
                      Child
                    </PreviewCard.Trigger>
                    <PreviewCard.Portal>
                      <PreviewCard.Positioner>
                        <PreviewCard.Popup data-testid="child-popup">
                          Child content
                        </PreviewCard.Popup>
                      </PreviewCard.Positioner>
                    </PreviewCard.Portal>
                  </PreviewCard.Root>
                </PreviewCard.Popup>
              </PreviewCard.Positioner>
            </PreviewCard.Portal>
          </PreviewCard.Root>
        );
      }

      render(() => <Test />);

      expect(screen.queryByTestId('parent-popup')).not.toBe(null);

      const childTrigger = screen.getByTestId('child-trigger');

      // Simulate hovering from parent content to child trigger
      fireEvent.pointerDown(childTrigger, { pointerType: 'mouse' });
      fireEvent.mouseEnter(childTrigger);
      fireEvent.mouseMove(childTrigger);

      await flushMicrotasks();

      // Parent popup should still be open after hovering the child trigger
      expect(screen.queryByTestId('parent-popup')).not.toBe(null);
    });

    function NestedPreviewCards(props: { defaultOpen?: boolean }) {
      return (
        <PreviewCard.Root defaultOpen={props.defaultOpen}>
          <PreviewCard.Trigger href="#" data-testid="parent-trigger">
            Parent
          </PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup data-testid="parent-popup">
                <div>Parent content</div>
                <PreviewCard.Root>
                  <PreviewCard.Trigger href="#" data-testid="child-trigger">
                    Child
                  </PreviewCard.Trigger>
                  <PreviewCard.Portal>
                    <PreviewCard.Positioner>
                      <PreviewCard.Popup data-testid="child-popup">Child content</PreviewCard.Popup>
                    </PreviewCard.Positioner>
                  </PreviewCard.Portal>
                </PreviewCard.Root>
              </PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      );
    }

    describe('race condition between close timers and hover-open logic', () => {
      useFakeTimers();

      it('keeps the parent open and re-opens the child when re-entering after partial close', async () => {
        render(() => <NestedPreviewCards defaultOpen />);

        // Events must be triggered on positioner elements (parent of popup)
        const parentPopup = screen.getByTestId('parent-popup').parentElement!;
        const childTrigger = screen.getByTestId('child-trigger');

        fireEvent.mouseEnter(childTrigger);
        fireEvent.mouseMove(childTrigger);

        tick(OPEN_DELAY);
        await flushMicrotasks();

        let childPopup = screen.getByTestId('child-popup').parentElement!;

        // Step 3: Move mouse outside all previews
        fireEvent.mouseLeave(childPopup);
        fireEvent.mouseLeave(parentPopup);
        fireEvent.mouseMove(document.body);

        // Advance partway through close delay but not all the way
        tick(CLOSE_DELAY / 2);
        await flushMicrotasks();

        // Step 4: Re-enter parent popup before it closes
        fireEvent.mouseEnter(parentPopup);

        // Let the child's close delay finish — child closes
        tick(CLOSE_DELAY);
        await flushMicrotasks();

        // Parent should still be open
        expect(screen.queryByTestId('parent-popup')).not.toBe(null);
        expect(screen.queryByTestId('child-popup')).toBe(null);

        // Step 5: Hover child trigger again to re-open child
        fireEvent.mouseEnter(childTrigger);
        fireEvent.mouseMove(childTrigger);

        tick(OPEN_DELAY);
        await flushMicrotasks();

        // Parent and child should be open
        expect(screen.queryByTestId('parent-popup')).not.toBe(null);
        childPopup = screen.getByTestId('child-popup').parentElement!;

        fireEvent.mouseLeave(childTrigger, { relatedTarget: childPopup });
        fireEvent.mouseLeave(parentPopup, { relatedTarget: childPopup });
        fireEvent.mouseEnter(childPopup);

        tick(CLOSE_DELAY);

        expect(screen.queryByTestId('parent-popup')).not.toBe(null);
        expect(screen.queryByTestId('child-popup')).not.toBe(null);
      });
    });

    describe('synchronized closing', () => {
      useFakeTimers();

      it('parent popup closes as soon as the child popup closes', async () => {
        render(() => <NestedPreviewCards />);

        const parentTrigger = screen.getByTestId('parent-trigger');
        fireEvent.mouseEnter(parentTrigger);
        tick(OPEN_DELAY);

        // Events must be triggered on positioner elements (parent of popup)
        const parentPopup = screen.getByTestId('parent-popup').parentElement!;
        const childTrigger = screen.getByTestId('child-trigger');

        fireEvent.mouseLeave(parentTrigger, { relatedTarget: parentPopup });
        fireEvent.mouseEnter(parentPopup);
        fireEvent.mouseEnter(childTrigger);
        tick(OPEN_DELAY);

        const childPopup = screen.getByTestId('child-popup').parentElement!;

        fireEvent.mouseLeave(childTrigger, { relatedTarget: childPopup });
        fireEvent.mouseLeave(parentPopup, { relatedTarget: childPopup });
        fireEvent.mouseEnter(childPopup);
        fireEvent.mouseLeave(childPopup);
        fireEvent.mouseMove(document.body);

        tick(CLOSE_DELAY + 10);
        await flushMicrotasks();

        expect(screen.queryByTestId('child-popup')).toBe(null);
        expect(screen.queryByTestId('parent-popup')).toBe(null);
      });
    });
  });

  describe('close requests', () => {
    it('reports the active trigger for an Escape close', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();
      render(() => (
        <PreviewCard.Root defaultOpen onOpenChange={onOpenChange}>
          <PreviewCard.Trigger href="#">Trigger</PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup>Content</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
      expect(screen.queryByText('Content')).not.toBe(null);

      await user.keyboard('[Escape]');
      flush();

      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(onOpenChange.mock.calls[0][1].reason).toBe(REASONS.escapeKey);
      expect(onOpenChange.mock.calls[0][1].trigger).toBe(screen.getByText('Trigger'));
    });
  });

  describe('popup tree membership', () => {
    function hoverInto(trigger: HTMLElement, positioner: HTMLElement) {
      fireEvent.mouseLeave(trigger, { relatedTarget: positioner });
      fireEvent.mouseEnter(positioner);
    }

    it('closes a nested preview card and its parent when the pointer leaves both', async () => {
      render(() => (
        <PreviewCard.Root>
          <PreviewCard.Trigger href="#" delay={0} closeDelay={0}>
            Outer
          </PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner data-testid="outer-positioner">
              <PreviewCard.Popup data-testid="outer">
                <PreviewCard.Root>
                  <PreviewCard.Trigger href="#" delay={0} closeDelay={0}>
                    Inner
                  </PreviewCard.Trigger>
                  <PreviewCard.Portal>
                    <PreviewCard.Positioner data-testid="inner-positioner">
                      <PreviewCard.Popup data-testid="inner">Inner content</PreviewCard.Popup>
                    </PreviewCard.Positioner>
                  </PreviewCard.Portal>
                </PreviewCard.Root>
              </PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));

      const outerTrigger = screen.getByText('Outer');
      fireEvent.mouseEnter(outerTrigger);
      fireEvent.mouseMove(outerTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('outer')).not.toBe(null);
      });
      const outerPositioner = screen.getByTestId('outer-positioner');
      hoverInto(outerTrigger, outerPositioner);

      const innerTrigger = screen.getByText('Inner');
      fireEvent.mouseEnter(innerTrigger);
      fireEvent.mouseMove(innerTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('inner')).not.toBe(null);
      });
      const innerPositioner = screen.getByTestId('inner-positioner');
      fireEvent.mouseLeave(innerTrigger, { relatedTarget: innerPositioner });
      fireEvent.mouseLeave(outerPositioner, { relatedTarget: innerPositioner });
      fireEvent.mouseEnter(innerPositioner);
      await flushMicrotasks();

      // Moving into the nested card keeps its parent open.
      await waitFor(() => expect(screen.getByTestId('outer')).toBeVisible());
      await waitFor(() => expect(screen.getByTestId('inner')).toBeVisible());

      fireEvent.mouseLeave(innerPositioner, { relatedTarget: document.body });

      await waitFor(() => {
        expect(screen.queryByTestId('inner')).toBe(null);
      });
      await waitFor(() => {
        expect(screen.queryByTestId('outer')).toBe(null);
      });
    });

    it('closes on leave after a nested preview card closes once its portal unmounted while open', async () => {
      const [innerOpen, setInnerOpen] = createSignal(false);
      const [innerPortal, setInnerPortal] = createSignal(true);

      function App() {
        return (
          <PreviewCard.Root>
            <PreviewCard.Trigger href="#" delay={0} closeDelay={0}>
              Outer
            </PreviewCard.Trigger>
            <PreviewCard.Portal>
              <PreviewCard.Positioner data-testid="outer-positioner">
                <PreviewCard.Popup data-testid="outer">
                  <PreviewCard.Root open={innerOpen()}>
                    <PreviewCard.Trigger href="#">Inner</PreviewCard.Trigger>
                    <Show when={innerPortal()}>
                      <PreviewCard.Portal>
                        <PreviewCard.Positioner>
                          <PreviewCard.Popup data-testid="inner">Inner content</PreviewCard.Popup>
                        </PreviewCard.Positioner>
                      </PreviewCard.Portal>
                    </Show>
                  </PreviewCard.Root>
                </PreviewCard.Popup>
              </PreviewCard.Positioner>
            </PreviewCard.Portal>
          </PreviewCard.Root>
        );
      }

      function setProps(next: { innerOpen: boolean; innerPortal: boolean }) {
        setInnerOpen(next.innerOpen);
        setInnerPortal(next.innerPortal);
        flush();
      }

      render(() => <App />);

      const outerTrigger = screen.getByText('Outer');
      fireEvent.mouseEnter(outerTrigger);
      fireEvent.mouseMove(outerTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('outer')).not.toBe(null);
      });
      const outerPositioner = screen.getByTestId('outer-positioner');
      hoverInto(outerTrigger, outerPositioner);

      setProps({ innerOpen: true, innerPortal: true });
      await waitFor(() => expect(screen.getByTestId('inner')).toBeVisible());
      // The nested card's portal unmounts while it's open, and then the card closes.
      setProps({ innerOpen: true, innerPortal: false });
      setProps({ innerOpen: false, innerPortal: false });
      await waitFor(() => expect(screen.getByTestId('outer')).toBeVisible());

      fireEvent.mouseLeave(outerPositioner, { relatedTarget: document.body });

      await waitFor(() => {
        expect(screen.queryByTestId('outer')).toBe(null);
      });
    });

    it('closes on leave while a kept-mounted preview card nested in it is closed', async () => {
      render(() => (
        <PreviewCard.Root>
          <PreviewCard.Trigger href="#" delay={0} closeDelay={0}>
            Outer
          </PreviewCard.Trigger>
          <PreviewCard.Portal>
            <PreviewCard.Positioner data-testid="outer-positioner">
              <PreviewCard.Popup data-testid="outer">
                <PreviewCard.Root>
                  <PreviewCard.Trigger href="#" delay={0} closeDelay={0}>
                    Inner
                  </PreviewCard.Trigger>
                  <PreviewCard.Portal keepMounted>
                    <PreviewCard.Positioner>
                      <PreviewCard.Popup data-testid="inner">Inner content</PreviewCard.Popup>
                    </PreviewCard.Positioner>
                  </PreviewCard.Portal>
                </PreviewCard.Root>
              </PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));

      const outerTrigger = screen.getByText('Outer');
      fireEvent.mouseEnter(outerTrigger);
      fireEvent.mouseMove(outerTrigger);
      await waitFor(() => {
        expect(screen.queryByTestId('outer')).not.toBe(null);
      });
      const outerPositioner = screen.getByTestId('outer-positioner');
      hoverInto(outerTrigger, outerPositioner);
      // The nested card stays mounted while closed.
      expect(screen.getByTestId('inner')).not.toBeVisible();

      fireEvent.mouseLeave(outerPositioner, { relatedTarget: document.body });

      await waitFor(() => {
        expect(screen.queryByTestId('outer')).toBe(null);
      });
    });
  });
});
