// Port of packages/react/test/filterablePopupConformanceTests.tsx
//
// Solid deviations:
// - `createComponent` is called inside `render(() => ...)` from `test-utils`, so the config has no
//   `render`; each case sets up its own `userEvent`. `setProps` becomes a signal read through a
//   getter on `rootProps.open`, and `act(...)` becomes `flush()`.
// - The "render element" label cases are dropped: `render` here is a tag name or a function, never
//   an element whose `aria-label` the popup or list could read (see `resolvePopupLabel.ts`).
// - Upstream's `skipIf(isJSDOM)` exit-animation cases run with a stubbed `getAnimations` on the
//   closing popup (jsdom has no Web Animations) instead of a 10s CSS animation.
// - Upstream skips the screen reader touch press under jsdom, where `isVirtualPointerEvent`
//   short-circuits. Here the case turns the platform's jsdom flag off, so the calling test file must
//   mock `base-utils/platform` with a writable copy of `env` (as `MenuFilterRoot.test.tsx` and
//   `SelectFilterRoot.test.tsx` do).
import { expect, vi, describe, it, onTestFinished } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { createElementRef, signal } from '../src/base-utils/signal';
import { platform } from '../src/base-utils/platform';
import { firePointer } from './pointer';

function waitSingleFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

/**
 * Contracts that `Menu.FilterProvider` and `Select.FilterProvider` share: input focus by opening
 * modality, label resolution, the keyboard-opening state across controlled closes, the trigger's
 * relay of navigation and typing to the input, Space in the input, focus kept on the input when
 * the list takes it, and an input that ignores keys and edits while the popup animates out.
 *
 * `createComponent` renders a filterable popup with a trigger (`data-testid="trigger"`), an
 * input labelled "Filter", and the items "Alpha", "Beta", and "Gamma".
 */
export function filterablePopupConformanceTests(config: FilterablePopupConformanceTestsConfig) {
  const { createComponent, itemRole } = config;
  const listRole = itemRole === 'option' ? 'listbox' : 'menu';

  // Solid: upstream's `setProps({ open })` becomes this signal.
  function renderControlled(initialOpen: boolean | undefined) {
    const [openProp, setOpenProp] = signal<boolean | undefined>(initialOpen);
    function ControlledTest() {
      const [open, setOpen] = signal(false);
      return createComponent({
        rootProps: {
          get open() {
            return openProp() ?? open();
          },
          onOpenChange: (next: boolean) => setOpen(next),
        },
      });
    }
    render(() => <ControlledTest />);
    return {
      setOpen(next: boolean | undefined) {
        setOpenProp(next);
        flush();
      },
    };
  }

  function openWithPointer(trigger: HTMLElement, init: PointerEventInit) {
    firePointer.down(trigger, { ...init, timeStamp: 10 });
    fireEvent.mouseDown(trigger, { detail: 1 });
    firePointer.up(trigger, { ...init, timeStamp: 20 });
    fireEvent.mouseUp(trigger, { detail: 1 });
    fireEvent.click(trigger, { detail: 1 });
  }

  // Holds the popup in its exit animation for the rest of the test.
  // Solid: jsdom has no Web Animations, so the closing popup reports a pending animation that
  // never finishes, standing in for upstream's 10s CSS exit animation.
  function slowExitAnimation() {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
    const animation = { finished: new Promise<void>(() => {}) };
    const original = (HTMLElement.prototype as any).getAnimations;
    (HTMLElement.prototype as any).getAnimations = function getAnimations(this: HTMLElement) {
      return this.getAttribute('role') === 'dialog' && this.hasAttribute('data-ending-style')
        ? [animation]
        : [];
    };
    onTestFinished(() => {
      (HTMLElement.prototype as any).getAnimations = original;
    });
  }

  // Renders the popup inside a form through a custom portal container.
  function FormTest(props: { onSubmit?: () => void }) {
    const container = createElementRef<HTMLFormElement>();
    return (
      <form
        ref={container.ref}
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit?.();
        }}
      >
        <Show when={container.el()}>
          {(element) =>
            createComponent({
              get portalContainer() {
                return element();
              },
            })
          }
        </Show>
        <button type="submit">Submit</button>
      </form>
    );
  }

  async function findFocusedInput() {
    const input = await screen.findByRole('searchbox', { name: 'Filter' });
    await waitFor(() => {
      expect(input).toHaveFocus();
    });
    return input;
  }

  describe('filterable popup conformance', () => {
    describe('input focus on open', () => {
      it.each([
        { pointerType: 'mouse', focuses: true },
        { pointerType: 'touch', focuses: false },
        { pointerType: 'pen', focuses: false },
      ])(
        'focuses the input only for a mouse open: $pointerType',
        async ({ pointerType, focuses }) => {
          const onInputFocus = vi.fn();
          render(() => createComponent({ onInputFocus }));
          const trigger = screen.getByTestId('trigger');
          trigger.focus();
          flush();

          openWithPointer(trigger, { pointerType });

          const input = await screen.findByRole('searchbox', { name: 'Filter' });
          await waitSingleFrame();
          flush();
          await waitFor(() => {
            expect(input.matches(':focus')).toBe(focuses);
          });
          expect(onInputFocus.mock.calls.length > 0).toBe(focuses);
          expect(input).not.toHaveAttribute('aria-activedescendant');
        },
      );

      // iOS VoiceOver presses with a touch whose contact is under a pixel and carries no pressure.
      it('focuses the input when a screen reader touch press opens', async () => {
        const env = platform.env as { jsdom: boolean };
        env.jsdom = false;
        onTestFinished(() => {
          env.jsdom = true;
        });
        render(() => createComponent({}));
        const trigger = screen.getByTestId('trigger');
        trigger.focus();
        flush();

        openWithPointer(trigger, {
          pointerType: 'touch',
          width: 0.333,
          height: 0.333,
          pressure: 0,
        });

        const input = await screen.findByRole('searchbox', { name: 'Filter' });
        await waitFor(() => {
          expect(input).toHaveFocus();
        });
      });
    });

    describe('labels', () => {
      it.each([
        { name: 'popup prop', part: 'popup', props: { 'aria-label': 'Explicit' } },
        { name: 'list prop', part: 'list', props: { 'aria-label': 'Explicit' } },
      ] as const)('uses an explicit label from the $name', async ({ part, props }) => {
        const user = userEvent.setup();
        render(() =>
          createComponent(part === 'popup' ? { popupProps: props } : { listProps: props }),
        );
        await user.click(screen.getByTestId('trigger'));

        const element = await screen.findByRole(part === 'popup' ? 'dialog' : listRole, {
          name: 'Explicit',
        });
        expect(element).not.toHaveAttribute('aria-labelledby');
      });
    });

    it('does not highlight an item when a controlled open follows a keyboard open', async () => {
      const user = userEvent.setup();
      const { setOpen } = renderControlled(undefined);
      screen.getByTestId('trigger').focus();
      flush();
      await user.keyboard('[ArrowDown]');
      const input = await findFocusedInput();
      await waitFor(() => {
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole(itemRole, { name: 'Alpha' }).id,
        );
      });

      setOpen(false);
      await waitFor(() => {
        expect(screen.queryByRole('searchbox', { name: 'Filter' })).toBe(null);
      });
      setOpen(true);

      const reopenedInput = await screen.findByRole('searchbox', { name: 'Filter' });
      await waitSingleFrame();
      flush();
      expect(reopenedInput).not.toHaveAttribute('aria-activedescendant');
    });

    it('does not submit a surrounding form with Enter while nothing is highlighted', async () => {
      const onSubmit = vi.fn();
      const user = userEvent.setup();
      render(() => <FormTest onSubmit={onSubmit} />);
      await user.click(screen.getByTestId('trigger'));
      const input = await findFocusedInput();
      expect(input.closest('form')).not.toBe(null);
      await user.keyboard('zz');
      expect(input).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('{Enter}');

      expect(onSubmit).not.toHaveBeenCalled();
    });

    // Safari ignores `autocomplete="off"` for contacts AutoFill unless the name contains "search",
    // so the input always takes that name and stays out of any surrounding form.
    it('names the input "search" and leaves it out of a surrounding form', async () => {
      const user = userEvent.setup();
      render(() => <FormTest />);
      await user.click(screen.getByTestId('trigger'));
      const input = (await findFocusedInput()) as HTMLInputElement;
      const form = input.closest('form');
      expect(form).not.toBe(null);
      await user.keyboard('zz');
      expect(input).toHaveValue('zz');

      expect(input).toHaveAttribute('name', 'search');
      expect(input.form).toBe(null);
      expect([...new FormData(form!).values()]).not.toContain('zz');
    });

    it('keeps the automatic highlight when typing moves it out from under the pointer', async () => {
      const user = userEvent.setup();
      render(() => createComponent({ providerProps: { autoHighlight: true } }));
      await user.click(screen.getByTestId('trigger'));
      const input = await findFocusedInput();
      await user.keyboard('a');
      const gamma = screen.getByRole(itemRole, { name: 'Gamma' });
      await user.hover(gamma);
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant', gamma.id);
      });

      // Only Gamma matches, so it moves to the top of the list, away from the resting pointer.
      await user.keyboard('m');
      await waitFor(() => {
        expect(screen.queryByRole(itemRole, { name: 'Alpha' })).toBe(null);
      });
      fireEvent.pointerLeave(gamma, { pointerType: 'mouse' });

      expect(input).toHaveAttribute('aria-activedescendant', gamma.id);
    });

    describe('Space in the input', () => {
      async function openAndHighlightAlpha(user: ReturnType<typeof userEvent.setup>, query = '') {
        await user.click(screen.getByTestId('trigger'));
        const input = await findFocusedInput();
        await user.keyboard(`${query}[ArrowDown]`);
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole(itemRole, { name: 'Alpha' }).id,
        );
        return input;
      }

      it('activates the highlighted item while the input is empty', async () => {
        const onAlphaClick = vi.fn();
        const user = userEvent.setup();
        render(() => createComponent({ onAlphaClick }));
        const input = await openAndHighlightAlpha(user);

        await user.keyboard(' ');

        expect(onAlphaClick).toHaveBeenCalledTimes(1);
        expect(input).toHaveValue('');
        await waitFor(() => {
          expect(screen.queryByRole('dialog')).toBe(null);
        });
      });

      it('does nothing while the input is empty and no item is highlighted', async () => {
        const onAlphaClick = vi.fn();
        const user = userEvent.setup();
        render(() => createComponent({ onAlphaClick }));
        await user.click(screen.getByTestId('trigger'));
        const input = await findFocusedInput();
        expect(input).not.toHaveAttribute('aria-activedescendant');

        await user.keyboard(' ');

        expect(input).toHaveValue('');
        expect(onAlphaClick).not.toHaveBeenCalled();
        expect(screen.getByRole('dialog')).toBeVisible();
      });

      it('types into a non-empty input with a highlighted item', async () => {
        const onAlphaClick = vi.fn();
        const user = userEvent.setup();
        render(() => createComponent({ onAlphaClick }));
        const input = await openAndHighlightAlpha(user, 'al');

        await user.keyboard(' ');

        expect(input).toHaveValue('al ');
        expect(onAlphaClick).not.toHaveBeenCalled();
      });
    });

    it('does not highlight an item when a controlled open follows an ignored keyboard open', async () => {
      const user = userEvent.setup();
      const { setOpen } = renderControlled(false);
      screen.getByTestId('trigger').focus();
      flush();
      await user.keyboard('[ArrowDown]');
      expect(screen.queryByRole('dialog')).toBe(null);

      setOpen(true);

      const input = await screen.findByRole('searchbox', { name: 'Filter' });
      await waitSingleFrame();
      flush();
      expect(input).not.toHaveAttribute('aria-activedescendant');
    });

    describe('list focus', () => {
      it('returns focus to the input when a press focuses the list', async () => {
        const user = userEvent.setup();
        render(() => createComponent({}));
        await user.click(screen.getByTestId('trigger'));
        const input = await findFocusedInput();
        const list = screen.getByRole(listRole);
        // A press on non-item content, such as a group label, focuses the list.
        expect(list).toHaveAttribute('tabindex');

        fireEvent.pointerDown(list);
        list.focus();
        flush();

        expect(input).toHaveFocus();
      });

      it('returns focus to the input when a touch press focuses the list after the touch ends', async () => {
        const user = userEvent.setup();
        render(() => createComponent({}));
        await user.click(screen.getByTestId('trigger'));
        const input = await findFocusedInput();
        const list = screen.getByRole(listRole);

        fireEvent.pointerDown(list, { pointerType: 'touch' });
        fireEvent.pointerUp(list, { pointerType: 'touch' });
        // Touch fires the compatibility mousedown, which focuses the list, after the touch ends.
        await new Promise((resolve) => {
          setTimeout(resolve, 20);
        });
        flush();
        list.focus();
        flush();

        expect(input).toHaveFocus();
      });

      it('keeps focus on the list when a screen reader moves it there from the input', async () => {
        const user = userEvent.setup();
        render(() => createComponent({}));
        await user.click(screen.getByTestId('trigger'));
        await findFocusedInput();
        const list = screen.getByRole(listRole);

        // Safari VoiceOver focuses the list as its cursor moves onto it, without pointer events.
        list.focus();
        flush();

        expect(list).toHaveFocus();
      });

      it('leaves focus on the list when the input did not have it', async () => {
        const user = userEvent.setup();
        render(() => createComponent({}));
        await user.click(screen.getByTestId('trigger'));
        const input = await findFocusedInput();
        const list = screen.getByRole(listRole);
        // A touch open leaves the input unfocused so the on-screen keyboard stays closed.
        input.blur();
        flush();

        list.focus();
        flush();

        expect(list).toHaveFocus();
      });
    });

    describe('while the popup animates out', () => {
      async function openWithKeyboardAndClose(user: ReturnType<typeof userEvent.setup>) {
        const trigger = screen.getByTestId('trigger');
        trigger.focus();
        flush();
        await user.keyboard('[ArrowDown]');
        const input = await findFocusedInput();
        await waitFor(() => {
          expect(input).toHaveAttribute('aria-activedescendant');
        });
        await user.keyboard('[Escape]');
        expect(screen.getByRole('dialog')).toHaveAttribute('data-ending-style');
        expect(input).toHaveFocus();
        return { trigger, input };
      }

      it.each(['ArrowDown', 'ArrowUp', 'Enter', 'End'])('ignores %s in the input', async (key) => {
        slowExitAnimation();
        const onOpenChange = vi.fn();
        const onAlphaClick = vi.fn();
        const user = userEvent.setup();
        render(() => createComponent({ rootProps: { onOpenChange }, onAlphaClick }));
        const { trigger, input } = await openWithKeyboardAndClose(user);
        const activeItemId = input.getAttribute('aria-activedescendant');

        await user.keyboard(`[${key}]`);

        expect(onOpenChange.mock.calls.map(([open]) => open)).toEqual([true, false]);
        expect(onAlphaClick).not.toHaveBeenCalled();
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(input.getAttribute('aria-activedescendant')).toBe(activeItemId);
      });

      it.each([
        { name: 'an empty query', query: '', matches: 3 },
        { name: 'a query', query: 'al', matches: 1 },
      ])('ignores text typed in the input with $name', async ({ query, matches }) => {
        slowExitAnimation();
        const onValueChange = vi.fn();
        const user = userEvent.setup();
        render(() => createComponent({ providerProps: { defaultValue: query, onValueChange } }));
        const { input } = await openWithKeyboardAndClose(user);
        // The closing popup keeps showing the query it closed with.
        expect(input).toHaveValue(query);
        expect(screen.getAllByRole(itemRole)).toHaveLength(matches);
        const changesBeforeTyping = onValueChange.mock.calls.map(([value, details]) => [
          value,
          details.reason,
        ]);

        await user.keyboard('m');

        expect(onValueChange.mock.calls.map(([value, details]) => [value, details.reason])).toEqual(
          changesBeforeTyping,
        );
        expect(input).toHaveValue(query);
        expect(screen.getAllByRole(itemRole)).toHaveLength(matches);
      });
    });

    describe('trigger relay', () => {
      async function openAndRefocusTrigger(user: ReturnType<typeof userEvent.setup>) {
        await user.click(screen.getByTestId('trigger'));
        const input = await findFocusedInput();
        const trigger = screen.getByTestId('trigger');
        trigger.focus();
        flush();
        expect(trigger).toHaveFocus();
        expect(input).not.toHaveAttribute('aria-activedescendant');
        return input;
      }

      it('moves focus to the input and highlights once for an arrow key on the trigger', async () => {
        const user = userEvent.setup();
        render(() => createComponent({ rootProps: { modal: false } }));
        const input = await openAndRefocusTrigger(user);

        await user.keyboard('[ArrowDown]');

        expect(input).toHaveFocus();
        expect(input).toHaveAttribute(
          'aria-activedescendant',
          screen.getByRole(itemRole, { name: 'Alpha' }).id,
        );
      });

      it('moves typing on the trigger into the input', async () => {
        const user = userEvent.setup();
        render(() => createComponent({ rootProps: { modal: false } }));
        const input = await openAndRefocusTrigger(user);

        await user.keyboard('b');

        expect(input).toHaveFocus();
        expect(input).toHaveValue('b');
        expect(screen.getAllByRole(itemRole).map((item) => item.textContent)).toEqual(['Beta']);
      });
    });
  });
}

export interface FilterablePopupTestProps {
  rootProps?: {
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
    modal?: boolean | undefined;
  };
  popupProps?: { 'aria-label'?: string };
  listProps?: { 'aria-label'?: string };
  providerProps?: {
    autoHighlight?: boolean | undefined;
    defaultValue?: string | undefined;
    onValueChange?: ((value: string, eventDetails: { reason: string }) => void) | undefined;
  };
  onInputFocus?: () => void;
  onAlphaClick?: () => void;
  portalContainer?: HTMLElement;
}

export interface FilterablePopupConformanceTestsConfig {
  createComponent: (props: FilterablePopupTestProps) => JSX.Element;
  itemRole: 'menuitem' | 'option';
}
