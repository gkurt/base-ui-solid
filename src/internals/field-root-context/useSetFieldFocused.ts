// Port of packages/react/src/internals/field-root-context/useSetFieldFocused.ts
// Solid: `disabled` is an accessor (upstream re-renders with a new value); the returned function is
// a plain, stable function and doubles as the focus owner identity, as upstream.
import { createEffect, type Accessor, untrack } from 'solid-js';
import { NOOP } from '../noop';
import { useFieldRootContext } from './FieldRootContext';

/**
 * Returns the field's `setFocused`, recording which control the focused state belongs to.
 *
 * Disabling or unmounting a focused control moves focus away without firing `blur`, so the focused
 * state would otherwise stay latched. A field can have several focus targets, so a control only
 * clears the shared state when focus last landed on itself. The stable callback doubles as that
 * identity.
 */
export function useSetFieldFocused(
  disabled: Accessor<boolean | undefined>,
  focusTargetRef: { current: Element | null },
  onFocusedChange?: ((focused: boolean) => void) | undefined,
) {
  const { setFocused, focusOwnerRef: fieldFocusOwnerRef } = useFieldRootContext();
  // Solid: outside a `Field.Root` the context is the shared default, and the effect that clears the
  // owner on unmount is skipped (below), so recording the owner there would keep the last focused
  // control, and its whole tree, alive. Nothing reads the owner without a field, so keep it local.
  const focusOwnerRef = setFocused === NOOP ? { current: undefined as unknown } : fieldFocusOwnerRef;

  const setFieldFocused = (focused: boolean) => {
    // A disabled target can still be focused (`aria-disabled` elements stay programmatically
    // focusable), but must not publish the field's focused styling.
    if (focused ? !untrack(disabled) : focusOwnerRef.current === setFieldFocused) {
      focusOwnerRef.current = focused && setFieldFocused;
      onFocusedChange?.(focused);
      setFocused(focused);
    }
  };

  // Solid: outside a `Field.Root` there is no focused state to keep in sync, so the effect is
  // skipped (the context is fixed for the component's lifetime).
  if (setFocused === NOOP && onFocusedChange === undefined) {
    return setFieldFocused;
  }

  // Re-run when `disabled` changes so a focused control releases the field even when the browser
  // does not fire `blur`. The setup reclaims focus that no focus event reported: StrictMode
  // re-running effects after a mount-time focus, a control focused before hydration, or an
  // `aria-disabled` control re-enabled while it kept focus.
  createEffect(
    () => disabled(),
    () => {
      const el = focusTargetRef.current;
      const root = el?.getRootNode() as Document | ShadowRoot | undefined;
      if (root?.activeElement === el) {
        setFieldFocused(true);
      }
      return () => setFieldFocused(false);
    },
  );

  return setFieldFocused;
}
