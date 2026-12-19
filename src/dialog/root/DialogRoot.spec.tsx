// Port of packages/react/src/dialog/root/DialogRoot.spec.tsx (type test, checked by `tsc --noEmit`)
import { expectType } from '../../base-utils/testUtils';
import { Dialog } from '..';

const numberPayloadHandle = Dialog.createHandle<number>();

const rootWithDirectChildren = (
  <Dialog.Root handle={numberPayloadHandle}>
    <Dialog.Portal />
  </Dialog.Root>
);

const rootWithFunctionChildren = (
  <Dialog.Root handle={numberPayloadHandle}>
    {({ payload }) => {
      expectType<number | undefined, typeof payload>(payload);
      return null;
    }}
  </Dialog.Root>
);

const triggerWithPayload = <Dialog.Trigger handle={numberPayloadHandle} payload={42} />;
const triggerWithoutPayload = <Dialog.Trigger handle={numberPayloadHandle} />;

const triggerWithInvalidPayload = (
  // @ts-expect-error The handle requires a number payload, not a string.
  <Dialog.Trigger handle={numberPayloadHandle} payload={'invalid'} />
);

() => numberPayloadHandle.open('id');
() => numberPayloadHandle.open(null);
// @ts-expect-error Dialog handles do not accept undefined trigger ids.
() => numberPayloadHandle.open(undefined);
