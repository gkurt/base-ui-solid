import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { Dialog } from '../../src/dialog';
import { AlertDialog } from '../../src/alert-dialog';
import { Popover } from '../../src/popover';
import { PreviewCard } from '../../src/preview-card';
import './overlays.css';

function ArrowSvg() {
  return (
    <svg width="20" height="10" viewBox="0 0 20 10" fill="none">
      <path d="M0 10 L10 0 L20 10 Z" class="ov-arrow-fill" />
    </svg>
  );
}

function NestedDialogDemo() {
  return (
    <Dialog.Root>
      <Dialog.Trigger class="ov-button">Open dialog</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop class="ov-backdrop" />
        <Dialog.Popup class="ov-dialog">
          <Dialog.Title class="ov-title">Notifications</Dialog.Title>
          <Dialog.Description class="ov-description">
            You are all caught up. Open a nested dialog to see stacking.
          </Dialog.Description>
          <div class="ov-actions">
            <Dialog.Root>
              <Dialog.Trigger class="ov-button">Customize</Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Popup class="ov-dialog">
                  <Dialog.Title class="ov-title">Customize notifications</Dialog.Title>
                  <Dialog.Description class="ov-description">
                    The parent dialog scales back while this one is open.
                  </Dialog.Description>
                  <div class="ov-actions">
                    <Dialog.Close class="ov-button">Done</Dialog.Close>
                  </div>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
            <Dialog.Close class="ov-button">Close</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function AlertDialogDemo() {
  const [deleted, setDeleted] = createSignal(false);
  return (
    <div class="ov-row">
      <AlertDialog.Root>
        <AlertDialog.Trigger class="ov-button ov-danger">Discard draft</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop class="ov-backdrop" />
          <AlertDialog.Popup class="ov-dialog">
            <AlertDialog.Title class="ov-title">Discard draft?</AlertDialog.Title>
            <AlertDialog.Description class="ov-description">You can't undo this action.</AlertDialog.Description>
            <div class="ov-actions">
              <AlertDialog.Close class="ov-button">Cancel</AlertDialog.Close>
              <AlertDialog.Close class="ov-button ov-danger" onClick={() => setDeleted(true)}>
                Discard
              </AlertDialog.Close>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <span class="ov-muted">{deleted() ? 'Draft discarded' : 'Outside press is ignored; Escape closes.'}</span>
    </div>
  );
}

function PopoverDemo() {
  return (
    <Popover.Root>
      <Popover.Trigger class="ov-button">Notifications</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8}>
          <Popover.Popup class="ov-popup">
            <Popover.Arrow class="ov-arrow">
              <ArrowSvg />
            </Popover.Arrow>
            <Popover.Title class="ov-title">Notifications</Popover.Title>
            <Popover.Description class="ov-description">You are all caught up. Good job!</Popover.Description>
            <Popover.Close class="ov-button">Dismiss</Popover.Close>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SidesDemo() {
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  return (
    <div class="ov-row">
      {sides.map((side) => (
        <Popover.Root>
          <Popover.Trigger class="ov-button">{side}</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner side={side} sideOffset={8}>
              <Popover.Popup class="ov-popup ov-small">
                <Popover.Arrow class="ov-arrow">
                  <ArrowSvg />
                </Popover.Arrow>
                Placed on {side}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ))}
    </div>
  );
}

function HoverPopoverDemo() {
  return (
    <Popover.Root>
      <Popover.Trigger class="ov-button" openOnHover delay={200} closeDelay={150}>
        Hover me
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} side="right">
          <Popover.Popup class="ov-popup">
            <Popover.Arrow class="ov-arrow">
              <ArrowSvg />
            </Popover.Arrow>
            <Popover.Title class="ov-title">Hover popover</Popover.Title>
            <Popover.Description class="ov-description">
              Move into me without closing. Click the trigger to make it stick.
            </Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PreviewCardDemo() {
  return (
    <p class="ov-text">
      The principles of good{' '}
      <PreviewCard.Root>
        <PreviewCard.Trigger class="ov-link" href="https://en.wikipedia.org/wiki/Typography">
          typography
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner sideOffset={8}>
            <PreviewCard.Popup class="ov-popup ov-card">
              <PreviewCard.Arrow class="ov-arrow">
                <ArrowSvg />
              </PreviewCard.Arrow>
              <strong>Typography</strong> is the art and technique of arranging type to make written language
              legible, readable and appealing when displayed.
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>{' '}
      remain in the digital age.
    </p>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Dialog (nested)', render: () => <NestedDialogDemo /> },
  { title: 'Alert Dialog', render: () => <AlertDialogDemo /> },
  { title: 'Popover', render: () => <PopoverDemo /> },
  { title: 'Popover sides', render: () => <SidesDemo /> },
  { title: 'Popover (open on hover)', render: () => <HoverPopoverDemo /> },
  { title: 'Preview Card', render: () => <PreviewCardDemo /> },
];

export default demos;
