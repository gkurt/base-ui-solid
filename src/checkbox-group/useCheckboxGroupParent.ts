// Port of packages/react/src/checkbox-group/useCheckboxGroupParent.ts
// Solid: `params.allValues` and `params.value` are read lazily (getters). `getParentProps` and
// `getChildProps` read the group state when they are called, so a caller computing them in a memo
// follows it as upstream's render does; their `onCheckedChange` closes over the values read in
// that call. The returned object is built once (its functions are stable).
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
  const disabledStatesRef = { current: new Map<string, boolean>() };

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

    if (!eventDetails.isCanceled) {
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
        const disabledStates = disabledStatesRef.current;
        const proposedSet = new Set(proposed);
        const mixedSet = new Set(mixed);
        const isProposed = (v: string) => proposedSet.has(v);
        const isMixed = (v: string) => mixedSet.has(v);
        const enabled = currentAllValues.filter((v) => !disabledStates.get(v));

        const allChecked = enabled.every(isProposed);
        const restoreMixed = !allChecked && !enabled.some(isProposed) && enabled.some(isMixed);

        const next = currentAllValues.filter((v) =>
          disabledStates.get(v) ? value.includes(v) : !allChecked && (!restoreMixed || isMixed(v)),
        );
        // The mixed selection keeps its own order, which a form may compare with the initial value.
        const nextValue = next.length === mixed.length && next.every(isMixed) ? mixed : next;

        changeValue(nextValue, mixed, eventDetails, value);
      },
    };
  };

  const getChildProps: UseCheckboxGroupParentReturnValue['getChildProps'] = (
    childValue: string,
  ) => {
    // Solid: the value upstream's render captures.
    const value = params.value;

    return {
      checked: value.includes(childValue),
      onCheckedChange(nextChecked, eventDetails) {
        const newValue = value.slice();
        if (nextChecked) {
          newValue.push(childValue);
        } else {
          newValue.splice(newValue.indexOf(childValue), 1);
        }

        changeValue(newValue, newValue, eventDetails);
      },
    };
  };

  return {
    getParentProps,
    getChildProps,
    registerChildId,
    disabledStatesRef,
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
  disabledStatesRef: { current: Map<string, boolean> };
  /**
   * Reports the `id` of the element a child checkbox exposes.
   */
  registerChildId: (value: string, id: string) => () => void;
  getParentProps: (indeterminate: boolean) => {
    indeterminate: boolean;
    checked: boolean;
    'aria-controls': string | undefined;
    onCheckedChange: (
      checked: boolean,
      eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
    ) => void;
  };
  getChildProps: (value: string) => {
    checked: boolean;
    onCheckedChange: (
      checked: boolean,
      eventDetails: BaseUIChangeEventDetails<BaseUIEventReasons['none']>,
    ) => void;
  };
}
