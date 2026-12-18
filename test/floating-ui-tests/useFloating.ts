// Solid-only: stands in for upstream's `packages/react/test/floating-ui-tests/useFloating`.
// A `FloatingRootStore` that follows an `open` accessor and the elements passed to its setters.
import type { Accessor } from 'solid-js';
import { signal } from '../../src/base-utils/signal';
import { useFloatingRootStore } from '../../src/utils/popups/floating-root/useFloatingRootStore';
import type { BaseUIChangeEventDetails } from '../../src/internals/createBaseUIEventDetails';

export function useTestFloating(options: {
  open: Accessor<boolean>;
  onOpenChange?: (open: boolean, eventDetails: BaseUIChangeEventDetails<string>) => void;
  nodeId?: string | undefined;
}) {
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const store = useFloatingRootStore({
    get open() {
      return options.open();
    },
    onOpenChange: (open, eventDetails) => options.onOpenChange?.(open, eventDetails),
    elements: {
      get anchor() {
        return reference();
      },
      get positionerElement() {
        return floating();
      },
    },
    get nodeId() {
      return options.nodeId;
    },
  });

  const refs = {
    setReference: (element: Element | null) => {
      setReference(element);
    },
    setFloating: (element: HTMLElement | null) => {
      setFloating(element);
    },
  };
  return { store, refs, setReference: refs.setReference, setFloating: refs.setFloating };
}
