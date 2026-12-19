// Port of packages/react/src/filter-dropdown/input/FilterDropdownInput.tsx
//
// Solid:
// - A plain function component; `ref` stays in the element props. Props are read lazily and the
//   state is a getter object. Attributes use their DOM names (`inputmode`, `autocomplete`...).
// - React's `onChange` on a text input becomes `onInput`, and `onFocus`/`onBlur` stay on the input
//   itself (they don't need to bubble).
// - React restores a controlled input after its change event; Solid doesn't. After each change
//   the input is written back to the rendered value once the flush settles, which leaves an
//   accepted edit (and its caret) alone. The value itself is written by an effect rather than the
//   props (see below).
// - Solid never calls refs with `null`, so the input clears the host's focus owner ref when it
//   unmounts.
// - The WebKit layout effect is a two-phase `createEffect` over `activeItemId`.
// - React focuses an `autoFocus` input when it mounts (upstream relies on that, e.g. for a replaced
//   input); Solid only sets the `autofocus` attribute, so the input focuses itself once mounted, as
//   `src/field/control/useFieldControl.ts` does.
import { createEffect, omit, onCleanup, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { platform } from '../../base-utils/platform';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement, closest } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import {
  useFilterDropdownItemContext,
  useFilterDropdownRootContext,
  useFilterDropdownValueContext,
} from '../root/FilterDropdownRootContext';
import { refocusOwner, isRefocusingOwner } from '../utils/refocusOwner';

const NO_FORM_ID = 'base-ui-filter-input-no-form';

type InputEvent = Event & { currentTarget: HTMLInputElement };

/**
 * @internal
 */
export function FilterDropdownInput(componentProps: FilterDropdownInputHostProps): JSX.Element {
  const elementProps = omit(
    componentProps,
    'render',
    'class',
    'style',
    'id',
    'disabled',
    'activeItemId',
    'navigationProps',
  );

  // Browsers flag a form field with neither an id nor a name.
  const id = useBaseUiId(() => componentProps.id as string | undefined);

  const context = useFilterDropdownRootContext();
  const { listRef } = useFilterDropdownItemContext();
  const value = useFilterDropdownValueContext();

  // IME text isn't committed until the composition ends, so filtering waits for it.
  const [composingValue, setComposingValue] = signal<string | null>(null);
  const isComposingRef = { current: false };

  const arrowKeyPressedRef = { current: false };
  const previousActiveItemIdRef = { current: untrack(() => componentProps.activeItemId) };

  const renderedValue = () => composingValue() ?? value();

  // An arrow key that steps off the list back to the input only removes `aria-activedescendant`,
  // which Safari VoiceOver doesn't follow: its cursor stays on the option. Focus passing through
  // the popup, whose focus handler hands it straight back, moves the cursor to the input.
  createEffect(
    () => componentProps.activeItemId,
    (activeItemId) => {
      const previousActiveItemId = previousActiveItemIdRef.current;
      previousActiveItemIdRef.current = activeItemId;
      const arrowKeyPressed = arrowKeyPressedRef.current;
      arrowKeyPressedRef.current = false;

      const input = context.focusOwnerRef.current;
      if (
        !platform.engine.webkit ||
        !arrowKeyPressed ||
        previousActiveItemId == null ||
        activeItemId != null ||
        input == null ||
        activeElement(ownerDocument(input)) !== input
      ) {
        return;
      }
      closest<HTMLElement>(input.parentNode, '[role="dialog"]')?.focus({ preventScroll: true });
      refocusOwner(input);
    },
  );

  // Solid: restores the rendered value once the change has been handled (see the file header).
  function restoreRenderedValue(input: HTMLInputElement) {
    queueMicrotask(() => {
      const rendered = untrack(renderedValue);
      if (input.value !== rendered) {
        input.value = rendered;
      }
    });
  }

  function commitValue(event: InputEvent) {
    restoreRenderedValue(event.currentTarget);
    // The input keeps focus until the popup unmounts. The query is held in place while it
    // animates out, so an edit made then would change the committed value behind it.
    if (!context.open) {
      return;
    }
    const nextValue = event.currentTarget.value;
    const reason = nextValue === '' ? REASONS.inputClear : REASONS.inputChange;
    context.onValueChange(nextValue, createChangeEventDetails(reason, event));
  }

  const state: FilterDropdownInputState = {
    get highlighted() {
      return (
        context.inputFocusVisible &&
        (!context.keyboardModality || componentProps.activeItemId == null)
      );
    },
  };

  // Solid: the host's focus owner ref is cleared when the input unmounts.
  let inputElement: HTMLInputElement | null = null;
  onCleanup(() => {
    if (inputElement !== null && context.focusOwnerRef.current === inputElement) {
      context.focusOwnerRef.current = null;
    }
    inputElement = null;
  });

  // Solid: React's mount-time `autoFocus` (see the file header).
  onSettled(() => {
    if (inputElement !== null && untrack(() => (componentProps as { autofocus?: boolean }).autofocus)) {
      inputElement.focus();
    }
  });

  // Solid: the value is written by its own effect, only when it differs. A spread re-applies a
  // bound `value` whenever any of its props changes, which would move the caret to the end
  // (upstream: React leaves an unchanged controlled value alone).
  createEffect(renderedValue, (nextValue) => {
    if (inputElement !== null && inputElement.value !== nextValue) {
      inputElement.value = nextValue;
    }
  });

  return useRenderElement('input', componentProps, {
    state,
    ref: [
      (element: HTMLInputElement) => {
        inputElement = element;
      },
      context.focusOwnerRef as { current: HTMLInputElement | null },
    ],
    props: [
      componentProps.navigationProps,
      {
        get id() {
          return id();
        },
        type: 'text',
        get disabled() {
          return context.disabled || componentProps.disabled;
        },
        get 'aria-activedescendant'() {
          return componentProps.activeItemId;
        },
        role: 'searchbox',
        inputmode: 'search',
        autocomplete: 'off',
        spellcheck: 'false',
        autocorrect: 'off',
        autocapitalize: 'none',
        // The aria-autocomplete 'list' value is only valid with `aria-haspopup` so we depend
        // on the searchbox role to communicate affordance, with an input label as fallback
        // https://w3c.github.io/aria/#aria-autocomplete
        'aria-autocomplete': undefined,
        get 'aria-controls'() {
          return context.listId;
        },
        onCompositionStart(event: CompositionEvent & { currentTarget: HTMLInputElement }) {
          // Some Android keyboards treat all typing as one composition.
          if (platform.os.android) {
            return;
          }
          isComposingRef.current = true;
          setComposingValue(event.currentTarget.value);
        },
        onCompositionEnd(event: CompositionEvent & { currentTarget: HTMLInputElement }) {
          if (!isComposingRef.current) {
            return;
          }
          isComposingRef.current = false;
          setComposingValue(null);
          commitValue(event);
        },
        onInput(event: InputEvent) {
          if (isComposingRef.current) {
            setComposingValue(event.currentTarget.value);
            return;
          }
          commitValue(event);
        },
        onKeyDown(event: KeyboardEvent) {
          context.setKeyboardModality(true);
          arrowKeyPressedRef.current = event.key.startsWith('Arrow');
        },
        onPointerDown() {
          context.setKeyboardModality(false);
        },
        onMouseEnter(event: MouseEvent & { currentTarget: HTMLInputElement }) {
          context.setKeyboardModality(false);
          // Take focus so typing filters immediately.
          if (context.open) {
            refocusOwner(event.currentTarget);
          }
        },
        onFocus(event: FocusEvent) {
          context.setInputFocusVisible(true);

          // A screen reader that followed `aria-activedescendant` put real focus on the item, so
          // focus returning from an item means the user moved back to the input on purpose and
          // the highlight no longer reflects where they are. The list's own key replay and
          // pointer refocus also pass through here and keep it.
          if (context.autoHighlight === 'always' || isRefocusingOwner()) {
            return;
          }
          const from = event.relatedTarget as HTMLElement | null;
          if (from !== null && listRef.current.includes(from)) {
            context.setActiveIndex(null);
          }
        },
        onBlur() {
          context.setInputFocusVisible(false);
        },
      } as HTMLProps,
      elementProps,
      {
        // Safari ignores `autocomplete="off"` for contacts AutoFill and guesses from the page
        // whether this is a contact field. A "search" token in the name is the one signal it
        // respects, and it decides when the input first gets focus, so the name is set from the
        // first render.
        name: 'search',
        // The query is UI state, not a form value. A `form` that names no element takes the input
        // out of any surrounding form, so it's never submitted and Enter never submits that form.
        form: NO_FORM_ID,
      },
    ],
  });
}

export interface FilterDropdownInputState {
  /**
   * Whether the input shows its focus ring.
   * Cleared when keyboard navigation highlights an item.
   */
  highlighted: boolean;
}

// The input always renders its own `name` and `form`.
export interface FilterDropdownInputProps extends Omit<
  BaseUIComponentProps<'input', FilterDropdownInputState>,
  'name' | 'form'
> {}

interface FilterDropdownInputHostProps extends FilterDropdownInputProps {
  /**
   * The id of the item the host highlights, which the input points at while it holds focus.
   */
  activeItemId?: string | undefined;
  /**
   * The host's list navigation props. The host routes key presses itself, so these exclude a
   * key handler.
   */
  navigationProps?: HTMLProps | undefined;
}

export namespace FilterDropdownInput {
  export type Props = FilterDropdownInputProps;
  export type State = FilterDropdownInputState;
}
