// Port of packages/react/src/field/utils/useFieldMessageId.ts
// Solid: `id` is an accessor. Upstream adds the id to the provider's `messageIds` from a layout
// effect; here the id is registered as a source the provider derives `messageIds` from
// (`registerMessageId`), so the control's `aria-describedby` updates in the same flush.
import { onCleanup, type Accessor } from 'solid-js';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';

/**
 * Registers `id` as a message that describes the field control while it is defined.
 */
export function useFieldMessageId(id: Accessor<string | undefined>) {
  const { registerMessageId } = useLabelableContext();

  onCleanup(registerMessageId(id));
}
