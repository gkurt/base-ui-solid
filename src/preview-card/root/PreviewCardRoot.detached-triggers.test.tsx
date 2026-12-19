// Port of packages/react/src/preview-card/root/PreviewCardRoot.detached-triggers.test.tsx
//
// Solid: rewritten against `test-utils`; `act(...)` becomes a call plus `flush()`, `setProps`
// becomes signals. `detachedTriggersConformanceTests` (test/detachedTriggersConformanceTests.tsx)
// is ported inline as the 'detached triggers conformance' block for the cases that run in jsdom.
// The `describe.skipIf(isJSDOM)` 'multiple triggers within Root' / 'multiple detached triggers'
// cases that only need events (no layout, no CSS animations) are ported too, driven with
// `fireEvent` instead of the real pointer.
// Dropped:
// - `beforeEach(resetBrowserPointer)` and the `pointer-events: none` trigger style: browser-only.
// - conformance 'multiple triggers' (`skipIf(isJSDOM)`; payload / active-trigger switching is
//   covered by the ported jsdom cases below) and 'reparenting' (`skipIf(isJSDOM)`).
// - 'resolves a trigger still registered to the previous root during a transient overlap': relies
//   on React committing two keyed Roots and a layout effect in one commit.
// - 'handle-backed root ownership' (`skipIf(isJSDOM)`, React root rendered outside `act`).
// - 'should reposition to a different trigger when reopened with keepMounted=true' (layout) and the
//   four close-transition cases (CSS animations): browser-only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, For, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { PreviewCard } from '..';
import type { PreviewCardHandle } from '../store/PreviewCardHandle';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

describe('<PreviewCard.Root />', () => {
  beforeEach(async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('detached triggers conformance', () => {
    const triggerProps = { href: '#', delay: 0, closeDelay: 0 };

    function Fixture(props: {
      handle: PreviewCardHandle<unknown>;
      triggerCount?: number;
      rootMounted?: boolean;
      rootFirst?: boolean;
      triggerDelay?: number;
    }) {
      const triggers = () => (
        <For each={Array.from({ length: props.triggerCount ?? 2 }, (_, index) => index + 1)}>
          {(number) => (
            <PreviewCard.Trigger
              {...triggerProps}
              delay={props.triggerDelay ?? 0}
              handle={props.handle}
              id={`trigger-${number}`}
              data-testid={`trigger-${number}`}
              payload={number}
            >
              {`Trigger ${number}`}
            </PreviewCard.Trigger>
          )}
        </For>
      );

      const root = () => (
        <Show when={props.rootMounted ?? true}>
          <PreviewCard.Root handle={props.handle}>
            {(arg: { payload: unknown }) => (
              <>
                <span data-testid="root-payload">
                  {arg.payload === undefined ? 'No payload' : String(arg.payload)}
                </span>
                <PreviewCard.Portal>
                  <PreviewCard.Positioner data-testid="positioner">
                    <PreviewCard.Popup data-testid="popup">
                      <span data-testid="content">{String(arg.payload)}</span>
                    </PreviewCard.Popup>
                  </PreviewCard.Positioner>
                </PreviewCard.Portal>
              </>
            )}
          </PreviewCard.Root>
        </Show>
      );

      return props.rootFirst ? (
        <>
          {root()}
          {triggers()}
        </>
      ) : (
        <>
          {triggers()}
          {root()}
        </>
      );
    }

    function getTrigger(number: number) {
      return screen.getByTestId(`trigger-${number}`);
    }

    async function waitForPopupOpen() {
      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toBe(null);
      });
    }

    async function waitForPopupClosed() {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    }

    async function waitForContent(text: string) {
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe(text);
      });
    }

    function expectActiveTrigger(activeNumber: number | null, triggerCount = 2) {
      for (let number = 1; number <= triggerCount; number += 1) {
        const trigger = getTrigger(number);
        if (number === activeNumber) {
          expect(trigger).toHaveAttribute('data-popup-open');
        } else {
          expect(trigger).not.toHaveAttribute('data-popup-open');
        }
      }
    }

    function countWarnings(consoleWarn: { mock: { calls: unknown[][] } }, text: string) {
      return consoleWarn.mock.calls.filter(
        ([message]) => typeof message === 'string' && message.includes(text),
      ).length;
    }

    describe('detached triggers', () => {
      describe('imperative actions on the handle', () => {
        it('opens by trigger id with its payload and closes', async () => {
          const handle = PreviewCard.createHandle();
          render(() => <Fixture handle={handle} />);

          expect(screen.queryByTestId('popup')).toBe(null);
          expect(handle.isOpen).toBe(false);

          handle.open('trigger-2');
          flush();
          await waitForContent('2');
          expect(handle.isOpen).toBe(true);
          expectActiveTrigger(2);

          handle.close();
          flush();
          await waitForPopupClosed();
          expect(handle.isOpen).toBe(false);
          expectActiveTrigger(null);
        });

        it('throws when opened with an unregistered trigger id', async () => {
          const handle = PreviewCard.createHandle();
          render(() => <Fixture handle={handle} />);

          expect(() => handle.open('missing')).toThrow(
            'was called with the trigger id "missing", but no matching trigger is registered',
          );
          expect(handle.isOpen).toBe(false);
        });
      });

      describe('root ownership', () => {
        it('ignores imperative calls while no root is attached and follows the root across remounts', async () => {
          const handle = PreviewCard.createHandle();
          const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
          const [rootMounted, setRootMounted] = createSignal(true);

          try {
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            render(() => <Fixture handle={handle} rootMounted={rootMounted()} />);
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            handle.open('trigger-1');
            flush();
            await waitForContent('1');
            expect(handle.isOpen).toBe(true);

            // Unmounting the root while open detaches it from the handle.
            setRootMounted(false);
            flush();
            expect(handle.isOpen).toBe(false);
            expect(screen.queryByTestId('popup')).toBe(null);

            consoleWarn.mockClear();
            handle.open('trigger-1');
            handle.close();
            expect(handle.isOpen).toBe(false);
            expect(countWarnings(consoleWarn, 'no root using this handle is mounted')).toBe(2);

            // A remounted root starts closed, without the previous payload, and is controllable.
            setRootMounted(true);
            flush();
            expect(screen.queryByTestId('popup')).toBe(null);
            expect(screen.getByTestId('root-payload').textContent).toBe('No payload');

            handle.open('trigger-2');
            flush();
            await waitForContent('2');
            expect(handle.isOpen).toBe(true);
          } finally {
            consoleWarn.mockRestore();
          }
        });

        it('drops a hover open pending when the root mounts and opens on the next hover', async () => {
          const delay = 50;
          const [rootMounted, setRootMounted] = createSignal(false);
          const handle = PreviewCard.createHandle();
          render(() => (
            <Fixture
              handle={handle}
              rootMounted={rootMounted()}
              triggerDelay={delay}
            />
          ));
          const trigger = getTrigger(1);

          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);
          setRootMounted(true);
          flush();

          await new Promise((resolve) => {
            setTimeout(resolve, delay * 2);
          });
          flush();
          expect(screen.queryByTestId('popup')).toBe(null);

          fireEvent.mouseLeave(trigger);
          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);
          await waitForContent('1');
          expectActiveTrigger(1);
        });

        it('registers a detached trigger declared after the root', async () => {
          const handle = PreviewCard.createHandle();
          render(() => <Fixture handle={handle} rootFirst />);

          const trigger = getTrigger(2);
          fireEvent.mouseEnter(trigger);
          fireEvent.mouseMove(trigger);
          await waitForContent('2');
          await waitForPopupOpen();
          expectActiveTrigger(2);
        });
      });
    });
  });

  describe('does not re-render inactive triggers', () => {
    function renderPreviewCard() {
      const handle = PreviewCard.createHandle();
      const bystander = { renders: 0 };

      render(() => (
        <div>
          <PreviewCard.Trigger handle={handle} id="trigger-1" href="#" delay={0} closeDelay={0}>
            Trigger 1
          </PreviewCard.Trigger>
          <PreviewCard.Trigger handle={handle} id="trigger-2" href="#" delay={0} closeDelay={0}>
            Trigger 2
          </PreviewCard.Trigger>
          <PreviewCard.Trigger
            handle={handle}
            id="trigger-3"
            render={(props) => {
              bystander.renders += 1;
              return <a {...props} />;
            }}
          >
            Trigger 3
          </PreviewCard.Trigger>
          <PreviewCard.Root handle={handle}>
            <PreviewCard.Portal>
              <PreviewCard.Positioner>
                <PreviewCard.Popup data-testid="popup">Content</PreviewCard.Popup>
              </PreviewCard.Positioner>
            </PreviewCard.Portal>
          </PreviewCard.Root>
        </div>
      ));

      bystander.renders = 0;
      return {
        handle,
        bystander,
        trigger1: screen.getByText('Trigger 1'),
        trigger2: screen.getByText('Trigger 2'),
      };
    }

    async function expectOpenedBy(trigger: HTMLElement) {
      expect(await screen.findByTestId('popup')).not.toBe(null);
      await waitFor(() => {
        expect(trigger).toHaveAttribute('data-popup-open');
      });
    }

    async function expectClosed(trigger: HTMLElement) {
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
      expect(trigger).not.toHaveAttribute('data-popup-open');
    }

    it('when opened and closed imperatively', async () => {
      const { handle, bystander, trigger1 } = renderPreviewCard();

      async function openAndClose() {
        handle.open('trigger-1');
        flush();
        await expectOpenedBy(trigger1);
        handle.close();
        flush();
        await expectClosed(trigger1);
      }

      await openAndClose();
      await openAndClose();
      expect(bystander.renders).toBe(0);
    });

    it('when the popup moves to another trigger', async () => {
      const { handle, bystander, trigger1, trigger2 } = renderPreviewCard();

      handle.open('trigger-1');
      flush();
      await expectOpenedBy(trigger1);
      handle.open('trigger-2');
      flush();
      await expectOpenedBy(trigger2);
      expect(trigger1).not.toHaveAttribute('data-popup-open');
      handle.close();
      flush();
      await expectClosed(trigger2);

      expect(bystander.renders).toBe(0);
    });

    it('when focus opens and closes the popup', async () => {
      const { bystander, trigger1 } = renderPreviewCard();

      async function openAndClose() {
        trigger1.focus();
        flush();
        await expectOpenedBy(trigger1);
        trigger1.blur();
        flush();
        await expectClosed(trigger1);
      }

      await openAndClose();
      await openAndClose();
      expect(bystander.renders).toBe(0);
    });

    it('when hover opens and closes the popup', async () => {
      const { bystander, trigger1, trigger2 } = renderPreviewCard();

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      await expectOpenedBy(trigger1);
      fireEvent.mouseLeave(trigger1);
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await expectOpenedBy(trigger2);
      fireEvent.mouseLeave(trigger2);
      await expectClosed(trigger2);

      expect(bystander.renders).toBe(0);
    });
  });

  describe('multiple triggers within Root', () => {
    type NumberPayload = { payload: number | undefined };

    it('should open the preview card immediately when hovering another trigger', async () => {
      const popupId = 'popup-id';
      render(() => (
        <PreviewCard.Root>
          {(arg: NumberPayload) => (
            <>
              <button type="button" aria-label="Initial focus" />
              <PreviewCard.Trigger href="#" delay={0} payload={1}>
                Trigger 1
              </PreviewCard.Trigger>

              {/* delay should be ignored when moving from already active trigger */}
              <PreviewCard.Trigger href="#" delay={2000} payload={2}>
                Trigger 2
              </PreviewCard.Trigger>

              <PreviewCard.Portal>
                <PreviewCard.Positioner>
                  <PreviewCard.Popup data-testid={popupId}>Content: {arg.payload}</PreviewCard.Popup>
                </PreviewCard.Positioner>
              </PreviewCard.Portal>
            </>
          )}
        </PreviewCard.Root>
      ));

      const trigger1 = screen.getByRole('link', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('link', { name: 'Trigger 2' });

      fireEvent.mouseEnter(trigger1);
      fireEvent.mouseMove(trigger1);
      await waitFor(() => {
        expect(screen.queryByTestId(popupId)).not.toBe(null);
      });
      expect(screen.getByTestId(popupId).textContent).toBe('Content: 1');

      fireEvent.mouseLeave(trigger1, { relatedTarget: trigger2 });
      fireEvent.mouseEnter(trigger2);
      fireEvent.mouseMove(trigger2);
      await flushMicrotasks();
      expect(screen.queryByTestId(popupId)).not.toBe(null);
      expect(screen.getByTestId(popupId).textContent).toBe('Content: 2');
    });

    it('should open again after escape when focusing another trigger', async () => {
      const popupId = 'popup-id';
      const user = userEvent.setup();
      render(() => (
        <PreviewCard.Root>
          <button type="button" aria-label="Initial focus" />
          <PreviewCard.Trigger href="#" delay={0}>
            Trigger 1
          </PreviewCard.Trigger>
          <PreviewCard.Trigger href="#" delay={0}>
            Trigger 2
          </PreviewCard.Trigger>

          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup data-testid={popupId}>Content</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));

      const trigger1 = screen.getByRole('link', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('link', { name: 'Trigger 2' });

      trigger1.focus();
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId(popupId)).not.toBe(null);
      });

      await user.keyboard('{Escape}');
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId(popupId)).toBe(null);
      });

      trigger2.focus();
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId(popupId)).not.toBe(null);
      });
    });

    it('should switch immediately when focusing another trigger while open', async () => {
      render(() => (
        <PreviewCard.Root>
          {(arg: NumberPayload) => (
            <>
              <button type="button" aria-label="Initial focus" />
              <PreviewCard.Trigger href="#" payload={1} delay={0}>
                Trigger 1
              </PreviewCard.Trigger>
              <PreviewCard.Trigger href="#" payload={2} delay={2000}>
                Trigger 2
              </PreviewCard.Trigger>

              <PreviewCard.Portal>
                <PreviewCard.Positioner>
                  <PreviewCard.Popup>
                    <span data-testid="content">{arg.payload}</span>
                  </PreviewCard.Popup>
                </PreviewCard.Positioner>
              </PreviewCard.Portal>
            </>
          )}
        </PreviewCard.Root>
      ));

      const trigger1 = screen.getByRole('link', { name: 'Trigger 1' });
      const trigger2 = screen.getByRole('link', { name: 'Trigger 2' });

      trigger1.focus();
      flush();
      await flushMicrotasks();
      await waitFor(() => {
        expect(screen.getByTestId('content').textContent).toBe('1');
      });

      trigger2.focus();
      flush();
      await flushMicrotasks();
      expect(screen.getByTestId('content').textContent).toBe('2');
    });

    function UnmountingTriggerTest(props: {
      showFirstTrigger: () => boolean;
      onOpenChange?: PreviewCard.Root.Props['onOpenChange'];
    }) {
      return (
        <div>
          <PreviewCard.Root
            defaultOpen
            defaultTriggerId="trigger-1"
            onOpenChange={props.onOpenChange}
          >
            {(arg: NumberPayload) => (
              <>
                <button type="button" aria-label="Initial focus" />
                <div>
                  <Show when={props.showFirstTrigger()}>
                    <PreviewCard.Trigger href="#" id="trigger-1" payload={1} delay={0}>
                      Trigger 1
                    </PreviewCard.Trigger>
                  </Show>
                  <PreviewCard.Trigger href="#" id="trigger-2" payload={2} delay={0}>
                    Trigger 2
                  </PreviewCard.Trigger>
                </div>

                <PreviewCard.Portal>
                  <PreviewCard.Positioner side="bottom" align="start">
                    <PreviewCard.Popup>
                      <span data-testid="content">{arg.payload}</span>
                    </PreviewCard.Popup>
                  </PreviewCard.Positioner>
                </PreviewCard.Portal>
              </>
            )}
          </PreviewCard.Root>
        </div>
      );
    }

    it('should close when the active trigger unmounts', async () => {
      const [showFirstTrigger, setShowFirstTrigger] = createSignal(true);

      render(() => <UnmountingTriggerTest showFirstTrigger={showFirstTrigger} />);

      expect(await screen.findByTestId('content')).toHaveTextContent('1');

      setShowFirstTrigger(false);
      flush();

      const trigger2 = screen.getByRole('link', { name: 'Trigger 2' });

      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(screen.queryByRole('link', { name: 'Trigger 1' })).toBe(null);
      expect(trigger2).not.toHaveAttribute('data-popup-open');
    });

    it('should remain open when the active trigger unmount close is canceled', async () => {
      const [showFirstTrigger, setShowFirstTrigger] = createSignal(true);
      const onOpenChange = vi.fn(
        (nextOpen: boolean, details: PreviewCard.Root.ChangeEventDetails) => {
          if (!nextOpen) {
            details.cancel();
          }
        },
      );

      render(() => (
        <UnmountingTriggerTest showFirstTrigger={showFirstTrigger} onOpenChange={onOpenChange} />
      ));

      expect(await screen.findByTestId('content')).toHaveTextContent('1');

      setShowFirstTrigger(false);
      flush();

      const trigger2 = screen.getByRole('link', { name: 'Trigger 2' });

      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(
          false,
          expect.objectContaining({ reason: 'none' }),
        );
      });
      expect(screen.queryByRole('link', { name: 'Trigger 1' })).toBe(null);
      expect(trigger2).not.toHaveAttribute('data-popup-open');
      expect(screen.getByTestId('content')).toHaveTextContent('1');
    });
  });

  describe('multiple detached triggers', () => {
    type NumberPayload = { payload: number | undefined };

    it('should close when the active detached trigger unmounts', async () => {
      const testPreviewCard = PreviewCard.createHandle<number>();
      const [showFirstTrigger, setShowFirstTrigger] = createSignal(true);

      function Test() {
        return (
          <div>
            <button type="button" aria-label="Initial focus" />
            <div>
              <Show when={showFirstTrigger()}>
                <PreviewCard.Trigger
                  href="#"
                  handle={testPreviewCard}
                  id="trigger-1"
                  payload={1}
                  delay={0}
                >
                  Trigger 1
                </PreviewCard.Trigger>
              </Show>
              <PreviewCard.Trigger
                href="#"
                handle={testPreviewCard}
                id="trigger-2"
                payload={2}
                delay={0}
              >
                Trigger 2
              </PreviewCard.Trigger>
            </div>

            <PreviewCard.Root handle={testPreviewCard} defaultOpen defaultTriggerId="trigger-1">
              {(arg: NumberPayload) => (
                <PreviewCard.Portal>
                  <PreviewCard.Positioner side="bottom" align="start">
                    <PreviewCard.Popup>
                      <span data-testid="content">{arg.payload}</span>
                    </PreviewCard.Popup>
                  </PreviewCard.Positioner>
                </PreviewCard.Portal>
              )}
            </PreviewCard.Root>
          </div>
        );
      }

      render(() => <Test />);

      expect(await screen.findByTestId('content')).toHaveTextContent('1');

      setShowFirstTrigger(false);
      flush();

      const trigger2 = screen.getByRole('link', { name: 'Trigger 2' });

      await waitFor(() => {
        expect(screen.queryByTestId('content')).toBe(null);
      });
      expect(screen.queryByRole('link', { name: 'Trigger 1' })).toBe(null);
      expect(trigger2).not.toHaveAttribute('data-popup-open');
    });
  });

  detachedTriggersConformanceTests({
    createHandle: PreviewCard.createHandle,
    Root: PreviewCard.Root,
    Trigger: PreviewCard.Trigger,
    Portal: PreviewCard.Portal,
    Positioner: PreviewCard.Positioner,
    Popup: PreviewCard.Popup,
    Viewport: PreviewCard.Viewport,
    // Keeps the real browser pointer from hovering the triggers; the suite dispatches the events.
    triggerProps: { href: '#', delay: 0, closeDelay: 0, style: { 'pointer-events': 'none' } },
    openInteractions: ['hover', 'focus'],
    ariaExpanded: false,
    throwOnMissingTrigger: true,
  });
});
