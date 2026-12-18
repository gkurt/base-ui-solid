// Port of packages/react/test/useTestInteractions.ts (reduced to what the interaction tests here use)
//
// Solid: upstream merges the props eagerly on every render. Here each getter returns one live
// props object (`mergePropsN` over live views of each interaction's props), so a getter is called
// once, when the element is rendered. Handlers follow `mergeProps` order (rightmost first); the
// tests here don't depend on it.
// Upstream keeps this helper in `packages/react/test`; it belongs in this repo's `test/` folder.
import type { Accessor } from 'solid-js';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import { mergePropsN } from '../../../merge-props/mergeProps';
import { FOCUSABLE_ATTRIBUTE } from '../constants';
import type { ElementProps } from '../types';
import { signal } from '../../../base-utils/signal';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import type { BaseUIChangeEventDetails } from '../../../internals/createBaseUIEventDetails';

type PropsKey = 'reference' | 'floating' | 'trigger';

export function useTestInteractions(propsList: Array<ElementProps | void> = []) {
  const views = (key: PropsKey) =>
    propsList.map((props) => createLiveProps(() => (props?.[key] ?? {}) as object));

  const reference = views('reference');
  const floating = views('floating');
  const trigger = views('trigger');

  const merge = (
    base: Record<string, unknown> | undefined,
    list: object[],
    userProps?: Record<string, unknown>,
  ) => mergePropsN<Record<string, any>>([base, ...list, userProps]);

  return {
    getReferenceProps: (userProps?: Record<string, unknown>) =>
      merge(undefined, reference, userProps),
    getFloatingProps: (userProps?: Record<string, unknown>) =>
      merge({ tabindex: -1, [FOCUSABLE_ATTRIBUTE]: '' }, floating, userProps),
    getTriggerProps: (userProps?: Record<string, unknown>) => merge(undefined, trigger, userProps),
  };
}

/**
 * Solid-only: stands in for upstream's `test/floating-ui-tests/useFloating` harness. A
 * `FloatingRootStore` that follows an `open` accessor and the elements the returned refs receive.
 */
export function useTestFloating(options: {
  open: Accessor<boolean>;
  onOpenChange: (open: boolean, eventDetails: BaseUIChangeEventDetails<string>) => void;
}) {
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const store = useFloatingRootStore({
    get open() {
      return options.open();
    },
    onOpenChange: (open, eventDetails) => options.onOpenChange(open, eventDetails),
    elements: {
      get anchor() {
        return reference();
      },
      get positionerElement() {
        return floating();
      },
    },
  });

  return {
    store,
    refs: {
      setReference: (element: Element) => {
        setReference(element);
      },
      setFloating: (element: HTMLElement | null) => {
        setFloating(element);
      },
    },
  };
}
