// Port of packages/react/src/field/utils/useFieldMessageId.ts
// Solid: `id` is an accessor; the layout effect becomes a two-phase `createEffect`.
import { createEffect, type Accessor } from 'solid-js';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';

/**
 * Registers `id` as a message that describes the field control while it is defined.
 */
export function useFieldMessageId(id: Accessor<string | undefined>) {
  const { setMessageIds } = useLabelableContext();

  createEffect(id, (currentId) => {
    if (!currentId) {
      return undefined;
    }

    setMessageIds((v) => v.concat(currentId));

    return () => {
      setMessageIds((v) => v.filter((item) => item !== currentId));
    };
  });
}
