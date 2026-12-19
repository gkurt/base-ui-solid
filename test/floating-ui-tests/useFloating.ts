// Solid-only `useTestFloating`: a `FloatingRootStore` that follows an `open` accessor and the
// elements passed to its setters. The upstream-shaped `useFloating` port follows it.
import { merge, untrack } from 'solid-js';
import type { Accessor } from 'solid-js';
import { isElement } from '@floating-ui/utils/dom';
import { signal } from '../../src/base-utils/signal';
import { useFloatingRootStore } from '../../src/utils/popups/floating-root/useFloatingRootStore';
import type { FloatingRootStore } from '../../src/utils/popups/floating-root/FloatingRootStore';
import { useBaseUIFloating } from '../../src/utils/popups/positioning/useFloating';
import type {
  ReferenceType,
  UseFloatingOptions,
  UseFloatingReturn,
} from '../../src/utils/popups/types';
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

// Port of packages/react/test/floating-ui-tests/useFloating.ts
// Solid: `options` is read lazily (pass getters for `open` and other changing values); the result
// reads through to `useBaseUIFloating`'s getters. `refs.setReference`/`refs.setFloating` hand the
// elements to the root store, as upstream's `useSyncedValue`s do, and `refs.domReference` holds the
// last DOM reference. `context.defaultPopupId` reads the store.
export function useFloating(
  options: UseFloatingOptions & { open?: boolean; nodeId?: string | undefined } = {},
) {
  const [localDomReference, setLocalDomReference] = signal<Element | null>(null);
  const [localFloatingElement, setLocalFloatingElement] = signal<HTMLElement | null>(null);
  const internalStore = useFloatingRootStore({
    get open() {
      return options.open ?? false;
    },
    onOpenChange: (open, eventDetails) => options.onOpenChange?.(open, eventDetails),
    elements: {
      get anchor() {
        return localDomReference();
      },
      get positionerElement() {
        return localFloatingElement();
      },
    },
    get nodeId() {
      return options.nodeId;
    },
  });
  // The ported Floating UI tests only pass stores created by `useFloatingRootStore`.
  const store = (untrack(() => options.rootStore) as FloatingRootStore | undefined) || internalStore;
  const domReference: { current: Element | null } = { current: null };

  const floating = useBaseUIFloating(
    merge(options, {
      rootStore: store,
    }) as UseFloatingOptions & { rootStore: FloatingRootStore },
  );
  const baseRefs = floating.refs;

  const setReference = (node: ReferenceType | null) => {
    if (isElement(node) || node === null) {
      domReference.current = node as Element | null;
      setLocalDomReference(node as Element | null);
    }
    baseRefs.setReference(node);
  };

  const setFloating = (node: HTMLElement | null) => {
    setLocalFloatingElement(node);
    baseRefs.setFloating(node);
  };

  const refs = { ...baseRefs, setReference, setFloating, domReference };
  const context = Object.create(floating.context, {
    refs: { value: refs },
    defaultPopupId: {
      get() {
        return store.state.defaultPopupId;
      },
    },
  }) as UseFloatingReturn['context'] & { refs: typeof refs; defaultPopupId: string | undefined };

  return Object.create(floating, {
    refs: { value: refs },
    context: { value: context },
  }) as Omit<UseFloatingReturn, 'refs' | 'context'> & {
    refs: typeof refs;
    context: typeof context;
  };
}
