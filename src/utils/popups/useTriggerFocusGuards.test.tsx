// Port of packages/react/src/utils/popups/useTriggerFocusGuards.test.tsx
// Solid: `act` becomes `flush`; `React.useState` becomes a signal; the fixtures' JSX arrays become
// `<For>` blocks in the same order, inside `<Show>` for the direction.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import { flush, isJSDOM, render, screen, waitFor } from 'test-utils';
import { Dialog } from '../../dialog';
import { Menu } from '../../menu';
import { Popover } from '../../popover';

describe.skipIf(isJSDOM)('useTriggerFocusGuards', () => {
  // Native Tab runs a microtask checkpoint between the trigger's blur and the guard's focus,
  // which `@testing-library`'s synthetic events skip.
  let user: Awaited<typeof import('vitest/browser')>['userEvent'];
  beforeAll(async () => {
    ({ userEvent: user } = await import('vitest/browser'));
  });

  beforeEach(() => {
    // The guards outlive `open` by a microtask only while exit animations run.
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
  });

  describe.each([
    { name: 'Popover', Component: Popover as unknown as typeof Menu },
    { name: 'Menu', Component: Menu },
  ])('$name', ({ name, Component }) => {
    function TestPopup(props: {
      tabIndex?: number;
      open?: boolean;
      onOpenChange?: (open: boolean) => void;
      class?: string;
      finalFocus?: Popover.Popup.Props['finalFocus'];
    }) {
      return (
        <Component.Root modal={false} open={props.open} onOpenChange={props.onOpenChange}>
          <Component.Trigger tabindex={props.tabIndex}>Toggle</Component.Trigger>
          <Component.Portal>
            <Component.Positioner>
              <Component.Popup
                class={props.class}
                data-testid="popup"
                finalFocus={props.finalFocus as any}
              >
                {name === 'Menu' ? (
                  <Menu.Item data-testid="inside">Inside</Menu.Item>
                ) : (
                  <button data-testid="inside">Inside</button>
                )}
              </Component.Popup>
            </Component.Positioner>
          </Component.Portal>
        </Component.Root>
      );
    }

    async function openPopup() {
      const trigger = screen.getByRole('button', { name: 'Toggle' });
      await user.click(trigger);
      // Menu moves focus to the popup itself; Popover moves it to the first tabbable inside.
      await waitFor(() => {
        expect(screen.getByTestId(name === 'Popover' ? 'inside' : 'popup')).toHaveFocus();
      });
      return trigger;
    }

    it('moves focus after the trigger when tabbing forward from the popup during its exit animation', async () => {
      render(() => (
        <div>
          <style>{`
            .popup[data-ending-style] { animation: fade-out 200ms forwards; }
            @keyframes fade-out { to { opacity: 0; } }
          `}</style>
          <TestPopup class="popup" />
          <button data-testid="after">After</button>
        </div>
      ));

      await openPopup();
      const inside = screen.getByTestId('inside');
      inside.focus();
      flush();
      await user.keyboard('{Escape}');
      flush();

      expect(screen.getByTestId('popup')).toHaveAttribute('data-ending-style');
      expect(inside).toHaveFocus();

      await user.tab();
      flush();

      const after = screen.getByTestId('after');
      expect(after).toHaveFocus();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });
      expect(after).toHaveFocus();
    });

    describe.each(['forward', 'backward'] as const)('tabbing %s', (direction) => {
      /** Puts focus on the element the upcoming Tab should leave from. */
      function focusTabOrigin(trigger: HTMLElement) {
        (direction === 'backward' ? trigger : screen.getByTestId('inside')).focus();
        flush();
      }

      it.each([
        ['ref', 0],
        ['function', 0],
        ['ref', -1],
        ['function', -1],
      ] as const)(
        'preserves the tab destination after the exit transition with finalFocus as a %s and trigger tabIndex=%s',
        async (finalFocusType, tabIndex) => {
          const finalFocusRef = { current: null as HTMLButtonElement | null };

          render(() => (
            <div>
              <style>{`
                .popup { transition: opacity 200ms; }
                .popup[data-ending-style] { opacity: 0; }
              `}</style>
              <button data-testid="before">Before</button>
              <TestPopup
                tabIndex={tabIndex}
                class="popup"
                finalFocus={finalFocusType === 'ref' ? finalFocusRef : () => true}
              />
              <button data-testid="after">After</button>
              <button
                ref={(el) => {
                  finalFocusRef.current = el;
                }}
              >
                Final focus
              </button>
            </div>
          ));

          const trigger = await openPopup();

          if (direction === 'backward' && name === 'Popover') {
            await user.tab({ shift: true });
          } else {
            // Menu closes on Shift+Tab from its content, so focus the trigger directly instead.
            focusTabOrigin(trigger);
          }

          expect(direction === 'backward' ? trigger : screen.getByTestId('inside')).toHaveFocus();
          expect(trigger).toHaveAttribute('aria-expanded', 'true');

          await user.tab({ shift: direction === 'backward' });

          const destination = screen.getByTestId(direction === 'backward' ? 'before' : 'after');
          expect(destination).toHaveFocus();
          await waitFor(() => {
            expect(screen.queryByTestId('popup')).toBe(null);
          });
          expect(destination).toHaveFocus();
          expect(trigger).toHaveAttribute('tabindex', String(tabIndex));
        },
      );

      it.each(['disabled', 'tabIndex', 'hidden', 'removed', 'inserted', 'reordered'] as const)(
        'uses the current tab order when an adjacent control is %s during close',
        async (change) => {
          function Fixture() {
            const [open, setOpen] = createSignal(false);
            const target = (
              <button data-testid="target">Target</button>
            ) as HTMLButtonElement;
            const candidate = (
              <button
                disabled={change === 'disabled' && !open()}
                tabindex={change === 'tabIndex' && !open() ? -1 : 0}
                hidden={change === 'hidden' && !open()}
              >
                Candidate
              </button>
            ) as HTMLButtonElement;
            const controls = () => {
              let result: Array<HTMLElement | false | null>;
              if (change === 'inserted') {
                result = [!open() && target, candidate];
              } else if (change === 'reordered') {
                result = open() ? [candidate, target] : [target, candidate];
              } else {
                result = [change === 'removed' && !open() ? null : candidate, target];
              }
              const items = result.filter((item): item is HTMLElement => Boolean(item));
              return direction === 'backward' ? items.reverse() : items;
            };

            return (
              <div>
                <Show when={direction === 'backward'}>
                  <For each={controls()}>{(item) => item}</For>
                </Show>
                <TestPopup tabIndex={-1} open={open()} onOpenChange={setOpen} />
                <Show when={direction === 'forward'}>
                  <For each={controls()}>{(item) => item}</For>
                </Show>
              </div>
            );
          }

          render(() => <Fixture />);
          focusTabOrigin(await openPopup());
          await user.tab({ shift: direction === 'backward' });

          expect(screen.getByTestId('target')).toHaveFocus();
          await waitFor(() => {
            expect(screen.queryByTestId('popup')).toBe(null);
          });
          expect(screen.getByTestId('target')).toHaveFocus();
        },
      );

      it('preserves the surrounding modal dialog focus trap', async () => {
        render(() => (
          <div>
            <button>Outside dialog</button>
            <Dialog.Root defaultOpen>
              <Dialog.Portal>
                <Dialog.Popup style={{ position: 'relative' }}>
                  {direction === 'forward' && <button>Inside dialog</button>}
                  <TestPopup tabIndex={-1} />
                  {direction === 'backward' && <button>Inside dialog</button>}
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        ));

        const destination = screen.getByRole('button', { name: 'Inside dialog' });
        await waitFor(() => {
          expect(destination).toHaveFocus();
        });

        focusTabOrigin(await openPopup());
        await user.tab({ shift: direction === 'backward' });

        await waitFor(() => {
          expect(screen.queryByTestId('popup')).toBe(null);
        });
        await waitFor(() => {
          expect(destination).toHaveFocus();
        });
      });

      it.each([0, -1])(
        'returns focus to the trigger when no outside element is tabbable and trigger tabIndex=%s',
        async (tabIndex) => {
          render(() => <TestPopup tabIndex={tabIndex} />);

          const trigger = await openPopup();
          focusTabOrigin(trigger);

          await user.tab({ shift: direction === 'backward' });

          expect(trigger).toHaveFocus();
          await waitFor(() => {
            expect(screen.queryByTestId('popup')).toBe(null);
          });
          expect(trigger).toHaveFocus();
          expect(trigger).toHaveAttribute('tabindex', String(tabIndex));
        },
      );
    });
  });
});
