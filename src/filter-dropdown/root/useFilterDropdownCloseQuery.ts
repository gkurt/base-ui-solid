// Port of packages/react/src/filter-dropdown/root/useFilterDropdownCloseQuery.ts
//
// Solid: the parameters are getters and the result is an accessor. `closeQuery` is a memo over
// `open` and `mounted` (see below), and the layout effect, a two-phase `createEffect` over the same
// two, only settles the pending reset. A close that unmounts in the same flush settles at once, as
// upstream's re-run would. The unmount cleanup is an `onCleanup`.
import { createEffect, createMemo, onCleanup, untrack, type Accessor } from 'solid-js';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { FilterDropdownRoot } from './FilterDropdownRootContext';

interface UseFilterDropdownCloseQueryParameters {
  open: boolean;
  mounted: boolean;
  value: string;
  onValueChange: (value: string, details: FilterDropdownRoot.ChangeEventDetails) => void;
}

/**
 * Retains the displayed query and filtered items while a filter popup closes, and clears the
 * committed value once it has unmounted. The input lives inside the popup, so the value stays in
 * use until then: clearing it earlier would change whatever the consumer renders from it, such
 * as externally filtered items, while the popup animates out.
 */
export function useFilterDropdownCloseQuery(
  parameters: UseFilterDropdownCloseQueryParameters,
): Accessor<string> {
  const previousOpenRef = { current: untrack(() => parameters.open) };
  const pendingResetRef = { current: false };

  const settlePendingReset = () => {
    pendingResetRef.current = false;
    if (untrack(() => parameters.value) !== '') {
      parameters.onValueChange('', createChangeEventDetails(REASONS.popupClose));
    }
  };

  // Solid: upstream keeps `closeQuery` in state that its layout effect sets when the popup closes
  // and clears once it reopens or unmounts. Set from an effect, it reached readers a flush after
  // `open`, and the effect re-ran on its own `onValueChange` write (EFFECT_RELAY_TEAR,
  // EFFECT_WRITES_OWN_SOURCE). It is derived from `open` and `mounted` here, taking the value the
  // popup closed with; the effect only settles the pending reset and tracks `open` and `mounted`.
  let memoPreviousOpen = previousOpenRef.current;
  const closeQuery = createMemo<string | null>((prev) => {
    const open = parameters.open;
    const mounted = parameters.mounted;
    const wasOpen = memoPreviousOpen;
    memoPreviousOpen = open;
    if (open || !mounted) {
      return null;
    }
    if (wasOpen) {
      const value = untrack(() => parameters.value);
      if (value !== '') {
        return value;
      }
    }
    return prev ?? null;
  });

  createEffect(
    () => [parameters.open, parameters.mounted] as const,
    ([open, mounted]) => {
      const wasOpen = previousOpenRef.current;
      previousOpenRef.current = open;
      if (wasOpen && !open && untrack(() => parameters.value) !== '') {
        pendingResetRef.current = true;
        if (!mounted) {
          settlePendingReset();
        }
      } else if ((open || !mounted) && pendingResetRef.current) {
        // A reopen that interrupts the exit never unmounts, so it settles the pending reset too.
        settlePendingReset();
      }
    },
  );

  onCleanup(() => {
    if (pendingResetRef.current) {
      settlePendingReset();
    }
  });

  return () => {
    const query = closeQuery();
    return !parameters.open && query !== null ? query : parameters.value;
  };
}
