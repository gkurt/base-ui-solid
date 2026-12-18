import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { createSignal } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './index';
import { AlertDialog } from '../alert-dialog';


function Basic(props: { onOpenChange?: any; modal?: any; disablePointerDismissal?: boolean }) {
  return (
    <Dialog.Root onOpenChange={props.onOpenChange} modal={props.modal} disablePointerDismissal={props.disablePointerDismissal}>
      <Dialog.Trigger>Open</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop data-testid="backdrop" />
        <Dialog.Popup data-testid="popup">
          <Dialog.Title>Title</Dialog.Title>
          <Dialog.Description>Desc</Dialog.Description>
          <input data-testid="field" />
          <Dialog.Close>Close</Dialog.Close>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

describe('Dialog', () => {
  it('opens on trigger click and wires aria', () => {
    render(() => <Basic />);
    const trigger = screen.getByText('Open');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByTestId('popup')).toBeNull();
    fireEvent.click(trigger);
    const popup = screen.getByTestId('popup');
    expect(popup).toHaveAttribute('role', 'dialog');
    expect(popup).toHaveAttribute('aria-modal', 'true');
    expect(popup).toHaveAttribute('data-open');
    expect(popup).toHaveAttribute('aria-labelledby', screen.getByText('Title').id);
    expect(popup).toHaveAttribute('aria-describedby', screen.getByText('Desc').id);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', popup.id);
    expect(trigger).toHaveAttribute('data-popup-open');
    expect(popup.closest('[data-base-ui-layer]')).not.toBeNull();
  });

  it('moves focus in on open and back to the trigger on close', async () => {
    render(() => <Basic />);
    const trigger = screen.getByText('Open');
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('field')));
    fireEvent.click(screen.getByText('Close'));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('closes on Escape with reason escape-key and unmounts after exit', async () => {
    const onOpenChange = vi.fn();
    render(() => <Basic onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'escape-key' }));
    expect(screen.getByTestId('popup')).toHaveAttribute('data-closed');
    await waitFor(() => expect(screen.queryByTestId('popup')).toBeNull());
  });

  it('closes on outside press (backdrop) unless disablePointerDismissal', async () => {
    const onOpenChange = vi.fn();
    render(() => <Basic onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.pointerDown(screen.getByTestId('backdrop'));
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'outside-press' }));
    await waitFor(() => expect(screen.queryByTestId('popup')).toBeNull());
  });

  it('disablePointerDismissal keeps it open on outside press', () => {
    render(() => <Basic disablePointerDismissal />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.pointerDown(document.body);
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
  });

  it('cancel() keeps it open', () => {
    render(() => <Basic onOpenChange={(open: boolean, d: any) => !open && d.cancel()} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
  });

  it('controlled open', () => {
    const [open, setOpen] = createSignal(false);
    render(() => (
      <Dialog.Root open={open()} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Popup data-testid="popup" />
        </Dialog.Portal>
      </Dialog.Root>
    ));
    expect(screen.queryByTestId('popup')).toBeNull();
    setOpen(true);
    flush();
    expect(screen.getByTestId('popup')).toBeInTheDocument();
  });

  it('nested dialogs: Escape closes only the top one; parent gets data-nested-dialog-open', async () => {
    render(() => (
      <Dialog.Root>
        <Dialog.Trigger>Outer</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Popup data-testid="outer">
            <Dialog.Root>
              <Dialog.Trigger>Inner</Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Backdrop data-testid="inner-backdrop" />
                <Dialog.Popup data-testid="inner" />
              </Dialog.Portal>
            </Dialog.Root>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ));
    fireEvent.click(screen.getByText('Outer'));
    fireEvent.click(screen.getByText('Inner'));
    expect(screen.getByTestId('inner')).toHaveAttribute('data-nested');
    expect(screen.getByTestId('outer')).toHaveAttribute('data-nested-dialog-open');
    expect(screen.getByTestId('outer').style.getPropertyValue('--nested-dialogs')).toBe('1');
    expect(screen.queryByTestId('inner-backdrop')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('inner')).toBeNull());
    expect(screen.getByTestId('outer')).toHaveAttribute('data-open');
    expect(screen.getByTestId('outer')).not.toHaveAttribute('data-nested-dialog-open');
  });

  it('modal={false} has no aria-modal', () => {
    render(() => <Basic modal={false} />);
    fireEvent.click(screen.getByText('Open'));
    expect(screen.getByTestId('popup')).not.toHaveAttribute('aria-modal');
  });
});

describe('AlertDialog', () => {
  it('uses role=alertdialog and ignores outside press, but Escape closes', async () => {
    render(() => (
      <AlertDialog.Root>
        <AlertDialog.Trigger>Delete</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Popup data-testid="popup">
            <AlertDialog.Title>Sure?</AlertDialog.Title>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    ));
    fireEvent.click(screen.getByText('Delete'));
    const popup = screen.getByTestId('popup');
    expect(popup).toHaveAttribute('role', 'alertdialog');
    expect(popup).toHaveAttribute('aria-modal', 'true');
    fireEvent.pointerDown(document.body);
    expect(popup).toHaveAttribute('data-open');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('popup')).toBeNull());
  });
});
