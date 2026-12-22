// Port of packages/react/src/internals/labelable-provider/useLabelableId.ts
// Solid: `params.id` and `params.enabled` are read lazily (getters) and the result is an accessor.
import { createEffect, onSettled, type Accessor } from 'solid-js';
import { NOOP } from '../noop';
import { useBaseUiId } from '../useBaseUiId';
import { idFromProp, type IdProp } from '../../base-utils/useId';
import { useLabelableContext } from './LabelableContext';

export function useLabelableId(params: UseLabelableIdParameters = {}): Accessor<string> {
  const enabled = () => params.enabled ?? true;

  const labelableContext = useLabelableContext();
  const { registerControlId, resetControlId } = labelableContext;

  // Deliberately not seeded with `id`: on React 17 the seed would stick around after the
  // `id` prop is removed, leaving the control on a stale id forever.
  // Solid: the generated id is fixed at setup.
  const defaultId = useBaseUiId()();
  // Solid: `false` (no id) reads as upstream's empty id.
  const idParam = () => (params.id === null ? null : idFromProp(params.id));

  // Solid: outside a labelable provider there is nothing to register with, so no effect is
  // created (the context is fixed for the component's lifetime).
  if (registerControlId === NOOP) {
    return () => (idParam() ?? defaultId)!;
  }

  const controlSourceRef = { current: Symbol() };
  const hasRegisteredRef = { current: false };
  const hadExplicitIdRef = { current: false };

  const unregisterControlId = () => {
    if (!hasRegisteredRef.current || registerControlId === NOOP) {
      return;
    }

    hasRegisteredRef.current = false;
    registerControlId(controlSourceRef.current, undefined);
  };

  createEffect(
    () => [idParam(), enabled()] as const,
    ([id, enabledValue]) => {
      if (!enabledValue || registerControlId === NOOP) {
        unregisterControlId();
        return undefined;
      }

      let nextId: string | null | undefined;

      if (id !== undefined) {
        hadExplicitIdRef.current = true;
        nextId = id;
      } else if (hadExplicitIdRef.current) {
        nextId = defaultId;
      } else {
        // An id-less replacement must claim the provider's fallback so a previously registered
        // explicit id is not retained after its control unmounts.
        resetControlId();
        return undefined;
      }

      // Either the control never had an explicit `id`, or React 17 has not assigned the
      // fallback id yet. Neither is worth registering.
      if (nextId === undefined) {
        unregisterControlId();
        return undefined;
      }

      hasRegisteredRef.current = true;
      registerControlId(controlSourceRef.current, nextId);

      return undefined;
    },
  );

  // Unregistering in the layout phase, not a passive effect: a replacement control's layout
  // effect would otherwise run first and still see the outgoing control's registration.
  onSettled(() => {
    return unregisterControlId;
  });

  // The provider's id wins until registration runs: the label renders `htmlFor` from the
  // provider's pre-registration state, so preempting it with an explicit `id` here would
  // leave the pair unassociated in server-rendered markup.
  return () => ((enabled() ? labelableContext.controlId : undefined) ?? idParam() ?? defaultId)!;
}

export interface UseLabelableIdParameters {
  /**
   * The control's `id`. Pass `null` for a control that takes its name from `aria-labelledby`
   * instead, so that the label omits `htmlFor`.
   */
  id?: IdProp | null;
  /**
   * Whether the control owns the label association of its labelable scope.
   * @default true
   */
  enabled?: boolean | undefined;
}

export type UseLabelableIdReturnValue = string;

export interface UseLabelableIdState {}
