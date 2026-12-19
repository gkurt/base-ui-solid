// Port of packages/react/src/combobox/utils/ComboboxInternalDismissButton.tsx
// Solid: a plain function component whose `ref` is a `{ current }` object. Solid never calls refs
// with `null`, so the ref is cleared in `onCleanup`. Events are native.
import { onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { visuallyHiddenInput } from '../../base-utils/visuallyHidden';
import { useButton } from '../../internals/use-button';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import { useComboboxRootContext } from '../root/ComboboxRootContext';

type DismissEvent = (MouseEvent | KeyboardEvent) & { currentTarget: HTMLElement };

/**
 * @internal
 */
export function ComboboxInternalDismissButton(props: {
  ref: { current: HTMLSpanElement | null };
}): JSX.Element {
  const store = useComboboxRootContext();

  const { buttonRef, getButtonProps } = useButton({
    native: false,
  });

  const forwardedRef = props.ref;
  let element: HTMLSpanElement | null = null;
  onCleanup(() => {
    if (forwardedRef.current === element) {
      forwardedRef.current = null;
    }
  });

  const mergedRef = useMergedRefs<HTMLSpanElement>(
    (node: HTMLSpanElement) => {
      element = node;
      forwardedRef.current = node;
    },
    buttonRef as any,
  );

  function handleDismiss(event: DismissEvent) {
    store.setOpen(false, createChangeEventDetails(REASONS.closePress, event, event.currentTarget));
  }

  const dismissProps = getButtonProps({
    onClick: handleDismiss,
  });

  return (
    <span
      ref={mergedRef as any}
      {...dismissProps}
      aria-label="Dismiss"
      tabindex={undefined}
      style={visuallyHiddenInput}
    />
  );
}
