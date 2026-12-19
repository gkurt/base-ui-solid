// Port of packages/react/src/alert-dialog/root/AlertDialogRoot.spec.tsx (type test, checked by
// `tsc --noEmit`)
import { expectType } from '../../base-utils/testUtils';
import { AlertDialog } from '..';
import { Dialog } from '../../dialog';

const numberPayloadHandle = AlertDialog.createHandle<number>();
const dialogHandle = Dialog.createHandle<number>();

() => numberPayloadHandle.open('id');
() => numberPayloadHandle.open(null);

const rootWithDirectChildren = (
  <AlertDialog.Root handle={numberPayloadHandle}>
    <AlertDialog.Portal />
  </AlertDialog.Root>
);

const rootWithFunctionChildren = (
  <AlertDialog.Root handle={numberPayloadHandle}>
    {({ payload }) => {
      expectType<number | undefined, typeof payload>(payload);
      return null;
    }}
  </AlertDialog.Root>
);

const triggerWithPayload = <AlertDialog.Trigger handle={numberPayloadHandle} payload={42} />;
const triggerWithoutPayload = <AlertDialog.Trigger handle={numberPayloadHandle} />;

const triggerWithInvalidPayload = (
  // @ts-expect-error The handle requires a number payload, not a string.
  <AlertDialog.Trigger handle={numberPayloadHandle} payload={'invalid'} />
);

const rootWithDialogHandle = (
  // @ts-expect-error Dialog handles cannot be used for alert dialogs.
  <AlertDialog.Root handle={dialogHandle}>
    <AlertDialog.Portal />
  </AlertDialog.Root>
);

const triggerWithDialogHandle = (
  // @ts-expect-error Dialog handles cannot be used for alert dialog triggers.
  <AlertDialog.Trigger handle={dialogHandle} />
);
