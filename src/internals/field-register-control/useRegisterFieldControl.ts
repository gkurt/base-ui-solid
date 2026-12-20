// Port of packages/react/src/internals/field-register-control/useRegisterFieldControl.ts
// Solid: `id`, `value`, `enabled` and `name` change over time, so they are accessors. The
// registration effect tracks them as upstream's dependency list does.
import { createEffect, onSettled, type Accessor } from 'solid-js';
import { NOOP } from '../noop';
import { useFieldRootContext } from '../field-root-context/FieldRootContext';
import type { FieldControlRegistration } from './useFieldControlRegistration';

export function useRegisterFieldControl(
  controlRef: FieldControlRegistration['controlRef'],
  id: Accessor<FieldControlRegistration['id']>,
  value: Accessor<FieldControlRegistration['value']>,
  getFormValueOverride?: FieldControlRegistration['getValue'],
  enabled: Accessor<boolean> = () => true,
  name?: Accessor<FieldControlRegistration['name']>,
) {
  const { registerFieldControl } = useFieldRootContext();
  // Solid: outside a `Field.Root` there is nothing to register with, so no effect is created
  // (the context is fixed for the component's lifetime).
  if (registerFieldControl === NOOP) {
    return;
  }
  const sourceRef = { current: Symbol() };

  // Re-register without unregistering first: re-registration with the same id updates the
  // form's fields Map entry in place, while a delete + re-add would move the field to the
  // end of the Map every time its value changes.
  createEffect(
    () => [enabled(), id(), name?.(), value()] as const,
    ([enabledValue, idValue, nameValue, valueValue]) => {
      const source = sourceRef.current;

      if (!enabledValue) {
        registerFieldControl(source, undefined);
        return;
      }

      const registration: FieldControlRegistration = {
        controlRef,
        getValue: getFormValueOverride,
        id: idValue,
        name: nameValue,
        value: valueValue,
      };

      registerFieldControl(source, registration);
    },
  );

  onSettled(() => {
    const source = sourceRef.current;
    return () => {
      registerFieldControl(source, undefined);
    };
  });
}
