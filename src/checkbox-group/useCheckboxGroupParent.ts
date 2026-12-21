// Port of packages/react/src/checkbox-group/useCheckboxGroupParent.ts
// Solid: `params.allValues` and `params.value` are read lazily (getters). `getParentProps` reads
// the group state when it is called, so a caller computing it in a memo follows it as upstream's
// render does; its `onCheckedChange` closes over the values read in that call.
// `onChildCheckedChange` reads the current value when it runs. The returned object is built once
// (its functions are stable).
import { createEffect, untrack } from 'solid-js';
import { signal } from '../base-utils/signal';
import { EMPTY_ARRAY } from '../base-utils/empty';
import type { BaseUIChangeEventDetails } from '../internals/createBaseUIEventDetails';
import type { BaseUIEventReasons } from '../internals/reasons';

function hasSameValues(a: readonly string[], b: readonly string[]) {
  return a === b || (a.length === b.length && a.every((v) => b.includes(v)));
}

export function useCheckboxGroupParent(
  params: UseCheckboxGroupParentParameters,
): UseCheckboxGroupParentReturnValue {
  const allValues = () => params.allValues ?? (EMPTY_ARRAY as string[]);
  const { onValueChange } = params;

  // The last proposed value and the mixed selection the parent returns to, which the cycle
  // advances from.
  const lastChangeRef = { current: null as LastChange | null };
  const [changeCommit, forceRender] = signal({});

  // How many disabled checkboxes each value has, which the parent leaves unchanged. Children
  // count themselves in a passive effect, which stays connected while Suspense hides them.
  // Solid: in an effect; there is no React Suspense that hides a subtree while keeping it mounted.
  const disabledCountsRef = { current: new Map<string, number>() };

  // The ids each value's checkboxes reported, so the parent can name them in `aria-controls`.

  // A `Map` rather than an object: checkbox values are consumer data, and a value like
  // `constructor` would otherwise read straight off `Object.prototype`.
  // Replace only the wrapper to rerender without cloning the growing registry.
  const [childIdsState, setChildIdsState] = signal({
    registry: new Map<string, readonly string[]>(),
  });

  const checked = () => params.value.length === allValues().length;
  const indeterminate = () => !checked() && params.value.length > 0;

  createEffect(
    () => [params.value, changeCommit()] as const,
    ([value]) => {
      const lastChange = lastChangeRef.current;
      if (lastChange) {
        lastChange.stored ??= value;
      }
    },
  );

  const changeValue = (
    nextValue: string[],
    mixed: string[],
    eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
    from?: string[],
  ) => {
    onValueChange?.(nextValue, eventDetails);

    // Without `allValues` there is no parent cycle to remember a mixed selection for.
    if (!eventDetails.isCanceled && untrack(() => params.allValues) !== undefined) {
      lastChangeRef.current = {
        proposed: nextValue,
        // A full selection isn't a mixed one to return to, even once `allValues` grows.
        mixed: mixed.length < untrack(allValues).length ? mixed : [],
        from,
      };
      // Commits even when the handler ignores the change, so a later `value` isn't read back
      // as what it stored.
      forceRender({});
    }
  };

  const registerChildId = (childValue: string, childId: string) => {
    const childIds = untrack(childIdsState).registry;
    childIds.set(childValue, (childIds.get(childValue) ?? EMPTY_ARRAY).concat(childId));
    setChildIdsState({ registry: childIds });

    return () => {
      const nextIds = (childIds.get(childValue) ?? EMPTY_ARRAY).filter((id) => id !== childId);
      if (nextIds.length === 0) {
        childIds.delete(childValue);
      } else {
        childIds.set(childValue, nextIds);
      }
      setChildIdsState({ registry: childIds });
    };
  };

  const onChildCheckedChange: UseCheckboxGroupParentReturnValue['onChildCheckedChange'] = (
    childValue,
    nextChecked,
    eventDetails,
  ) => {
    // Solid: read like an event handler (untracked).
    const value = untrack(() => params.value);
    const nextValue = nextChecked
      ? [...value, childValue]
      : value.filter((item) => item !== childValue);

    changeValue(nextValue, nextValue, eventDetails);
  };

  const getParentProps: UseCheckboxGroupParentReturnValue['getParentProps'] = (
    indeterminateProp,
  ) => {
    // Solid: the values upstream's render captures.
    const value = params.value;
    const currentAllValues = allValues();
    const currentChecked = checked();
    const currentIndeterminate = indeterminate();
    const registry = childIdsState().registry;

    return {
      indeterminate: currentIndeterminate,
      checked: currentChecked,
      // Children report their own rendered id, so a custom `id` survives and no unmounted
      // element is named.
      'aria-controls':
        currentAllValues.flatMap((v) => registry.get(v) ?? EMPTY_ARRAY).join(' ') || undefined,
      onCheckedChange(_, eventDetails) {
        // Restart the cycle from a value set from outside, or from a partial selection only the
        // parent's `indeterminate` prop knows about, as with a nested group.
        let lastChange = lastChangeRef.current;
        if (
          (indeterminateProp && !currentIndeterminate) ||
          !lastChange?.stored ||
          (!hasSameValues(value, lastChange.stored) && !hasSameValues(value, lastChange.proposed))
        ) {
          lastChange = null;
        }
        const mixed = lastChange?.mixed ?? value;
        // Retry a parent change if the handler kept the same selection, even in a new array.
        const proposed =
          lastChange && (!lastChange.from || !hasSameValues(value, lastChange.from))
            ? lastChange.proposed
            : value;

        // Disabled children keep their current state while enabled children cycle through all,
        // none, and the remembered mixed selection.
        const isDisabled = (v: string) => Boolean(disabledCountsRef.current.get(v));
        const proposedSet = new Set(proposed);
        const mixedSet = new Set(mixed);
        const isProposed = (v: string) => proposedSet.has(v);
        const isMixed = (v: string) => mixedSet.has(v);
        const enabled = currentAllValues.filter((v) => !isDisabled(v));

        const allChecked = enabled.every(isProposed);
        const restoreMixed = !allChecked && !enabled.some(isProposed) && enabled.some(isMixed);

        const next = currentAllValues.filter((v) =>
          isDisabled(v) ? value.includes(v) : !allChecked && (!restoreMixed || isMixed(v)),
        );
        // The mixed selection keeps its own order, which a form may compare with the initial value.
        const nextValue = next.length === mixed.length && next.every(isMixed) ? mixed : next;

        changeValue(nextValue, mixed, eventDetails, value);
      },
    };
  };

  return {
    getParentProps,
    onChildCheckedChange,
    registerChildId,
    disabledCountsRef,
  };
}

interface LastChange {
  proposed: string[];
  mixed: string[];
  // The value a parent change was made from.
  from?: string[] | undefined;
  // The value in the commit the change rendered in, which the handler may have transformed.
  stored?: string[] | undefined;
}

export interface UseCheckboxGroupParentParameters {
  /** Solid: a getter (changes over time). */
  readonly allValues?: string[] | undefined;
  /** Solid: a getter (changes over time). */
  readonly value: string[];
  onValueChange?:
    | ((
        value: string[],
        eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
      ) => void)
    | undefined;
}

export interface UseCheckboxGroupParentReturnValue {
  disabledCountsRef: { current: Map<string, number> };
  /**
   * Reports the `id` of the element a child checkbox exposes.
   */
  registerChildId: (value: string, id: string) => () => void;
  /**
   * Reports that a child checkbox was ticked or unticked.
   */
  onChildCheckedChange: (
    value: string,
    checked: boolean,
    eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
  ) => void;
  getParentProps: (indeterminate: boolean) => {
    indeterminate: boolean;
    checked: boolean;
    'aria-controls': string | undefined;
    onCheckedChange: (
      checked: boolean,
      eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
    ) => void;
  };
}
