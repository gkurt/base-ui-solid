// Port of packages/react/test/popupStoreTestUtils.tsx
// Lives in test/ like upstream (packages/react/test).
//
// Upstream keeps this helper in the package's `test/` folder; it lives next to the popup tests here
// until the repo's `test/` folder takes package helpers.
// Solid: the test components register from effects keyed on their props, and `useTriggerRegistration`
// / `useTriggerDataForwarding` take accessors.
import { createEffect } from 'solid-js';
import { vi } from 'vitest';
import { ReactStore } from '../src/base-utils/store';
import { createInitialPopupStoreState, createPopupStoreContext, popupStoreSelectors } from '../src/utils/popups/store';
import type { PopupStoreContext, PopupStoreSelectors, PopupStoreState } from '../src/utils/popups/store';
import { useTriggerDataForwarding, useTriggerRegistration } from '../src/utils/popups/popupStoreUtils';
import type { BaseUIChangeEventDetails } from '../src/types';

export type TestPopupStore = ReactStore<
  PopupStoreState<unknown>,
  PopupStoreContext<unknown>,
  PopupStoreSelectors
> & {
  setOpen: (open: boolean, eventDetails: BaseUIChangeEventDetails<string>) => void;
};

/**
 * Creates a bare popup store whose `setOpen` only writes `open`.
 */
export function createTestPopupStore() {
  const store = new ReactStore<
    PopupStoreState<unknown>,
    PopupStoreContext<unknown>,
    PopupStoreSelectors
  >(
    createInitialPopupStoreState(),
    createPopupStoreContext(),
    popupStoreSelectors,
  ) as TestPopupStore;

  store.setOpen = vi.fn((open) => {
    store.set('open', open);
  });

  return store;
}

/**
 * Registers `element` as a trigger of `store`.
 */
export function TestTrigger(props: {
  id: string;
  store: ReactStore<PopupStoreState<unknown>, PopupStoreContext<unknown>, PopupStoreSelectors>;
  element: HTMLElement;
  repeat?: number;
}) {
  const register = useTriggerRegistration(
    () => props.id,
    () => props.store,
  );

  // `register` is stable, so the caller owns migration by keying this effect on `[store, id]`.
  createEffect(
    () => [props.repeat ?? 1, props.element, props.store, props.id] as const,
    ([repeat, element]) => {
      for (let i = 0; i < repeat; i += 1) {
        register(element);
      }
      return () => {
        register(null);
      };
    },
  );

  return null;
}

/**
 * Registers `element` as a trigger of `store` and forwards `payload` while it is active.
 */
export function TestForwardedTrigger(props: {
  id: string;
  store: ReactStore<PopupStoreState<unknown>, PopupStoreContext<unknown>, PopupStoreSelectors>;
  element: HTMLElement;
  payload?: unknown;
}) {
  const elementRef: { current: Element | null } = { current: null };
  const { registerTrigger } = useTriggerDataForwarding(
    () => props.id,
    elementRef,
    () => props.store,
    {
      get payload() {
        return props.payload;
      },
    },
  );

  createEffect(
    () => props.element,
    (element) => {
      elementRef.current = element;
      registerTrigger(element);
      return () => {
        registerTrigger(null);
        elementRef.current = null;
      };
    },
  );

  return null;
}
