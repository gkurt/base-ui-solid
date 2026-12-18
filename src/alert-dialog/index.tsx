import { merge } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Dialog, DialogContextProvider, createDialogRoot } from '../dialog';
import type { OverlayRootProps } from '../popover/shared';

export interface AlertDialogRootProps extends OverlayRootProps {
  children?: JSX.Element;
}

/**
 * A dialog that requires a user response. Always modal, `role="alertdialog"`,
 * and not dismissible by clicking outside (Escape still closes it).
 */
function AlertDialogRoot(props: AlertDialogRootProps) {
  const ctx = createDialogRoot(merge(props, { modal: true as const }), 'alertdialog', () => false);
  return <DialogContextProvider value={ctx}>{props.children}</DialogContextProvider>;
}

export const AlertDialog = {
  Root: AlertDialogRoot,
  Trigger: Dialog.Trigger,
  Portal: Dialog.Portal,
  Backdrop: Dialog.Backdrop,
  Popup: Dialog.Popup,
  Title: Dialog.Title,
  Description: Dialog.Description,
  Close: Dialog.Close,
};
