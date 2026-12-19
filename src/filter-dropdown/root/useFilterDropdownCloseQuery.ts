// Port of packages/react/src/filter-dropdown/root/useFilterDropdownCloseQuery.ts
//
// Solid: the parameters are getters and the result is an accessor. The layout effect is a
// two-phase `createEffect` over `open`, `mounted` and `value`. Upstream also re-runs it when
// `closeQuery` changes; a plain mirror of it is read instead (an effect can't write a signal its
// compute reads), and the close that unmounts in the same flush settles at once, as upstream's
// re-run would. The unmount cleanup is an `onCleanup`.
import { createEffect, onCleanup, untrack, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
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
  const [closeQuery, setCloseQuery] = signal<string | null>(null);
  // Solid: the latest written `closeQuery`.
  let currentCloseQuery: string | null = null;

  const previousOpenRef = { current: untrack(() => parameters.open) };
  const pendingResetRef = { current: false };

  const settlePendingReset = () => {
    pendingResetRef.current = false;
    if (untrack(() => parameters.value) !== '') {
      parameters.onValueChange('', createChangeEventDetails(REASONS.popupClose));
    }
  };

  function writeCloseQuery(next: string | null) {
    currentCloseQuery = next;
    setCloseQuery(next);
  }

  createEffect(
    () => [parameters.open, parameters.mounted, parameters.value] as const,
    ([open, mounted, value]) => {
      const wasOpen = previousOpenRef.current;
      previousOpenRef.current = open;
      if (wasOpen && !open && value !== '') {
        pendingResetRef.current = true;
        writeCloseQuery(value);
        if (!mounted) {
          writeCloseQuery(null);
          settlePendingReset();
        }
      } else if ((open || !mounted) && currentCloseQuery !== null) {
        // A reopen that interrupts the exit never unmounts, so it settles the pending reset too.
        writeCloseQuery(null);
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
