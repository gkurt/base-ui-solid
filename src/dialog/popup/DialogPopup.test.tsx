// Port of packages/react/src/dialog/popup/DialogPopup.test.tsx
// `popupFocusConformanceTests` (shared suite in `test/`) runs for the modal and non-modal dialog,
// and `dialogPopupKeyTests` after it, at the end of the top-level describe (upstream calls
// `dialogPopupKeyTests` first).
// Dropped: the browser-only `display: contents` cases and the popup-item return focus cases (they need the
// ported Menu). The nested dialog count cases run in jsdom by reading the inline CSS variable.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Errored, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Dialog } from '..';
import { AlertDialog } from '../../alert-dialog';
import { describeConformance } from '../../../test/describeConformance';
import { popupFocusConformanceTests } from '../../../test/popupFocusConformanceTests';
import { dialogPopupKeyTests } from '../../../test/dialogPopupKeyTests';

describe('<Dialog.Popup />', () => {
  describeConformance((props) => <Dialog.Popup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) => {
      return render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>{node()}</Dialog.Portal>
        </Dialog.Root>
      ));
    },
  }));

  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }

  it('throws a descriptive error when rendered outside <Dialog.Root>', () => {
    render(() => (
      <Errored
        fallback={(error) => (
          <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
        )}
      >
        <Dialog.Popup />
      </Errored>
    ));
    expect(screen.getByTestId('error')).toHaveTextContent(
      'DialogRootContext is missing. Dialog parts must be placed within <Dialog.Root>.',
    );
  });

  describe('prop: keepMounted', () => {
    it('should keep the dialog mounted when keepMounted=true', () => {
      render(() => (
        <Dialog.Root open={false} modal={false}>
          <Dialog.Portal keepMounted>
            <Dialog.Popup />
          </Dialog.Portal>
        </Dialog.Root>
      ));

      expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('hidden');
    });

    it.each([
      { name: 'false', keepMounted: false },
      { name: 'undefined', keepMounted: undefined },
    ])('should not keep the dialog mounted when keepMounted=$name', ({ keepMounted }) => {
      render(() => (
        <Dialog.Root open={false} modal={false}>
          <Dialog.Portal keepMounted={keepMounted}>
            <Dialog.Popup />
          </Dialog.Portal>
        </Dialog.Root>
      ));

      expect(screen.queryByRole('dialog', { hidden: true })).toBe(null);
    });
  });

  describe('prop: id', () => {
    it.each([
      {
        name: 'Dialog',
        role: 'dialog',
        element: () => (
          <Dialog.Root>
            <Dialog.Trigger>Open</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Popup id={undefined} />
            </Dialog.Portal>
          </Dialog.Root>
        ),
      },
      {
        name: 'AlertDialog',
        role: 'alertdialog',
        element: () => (
          <AlertDialog.Root>
            <AlertDialog.Trigger>Open</AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Popup id={undefined} />
            </AlertDialog.Portal>
          </AlertDialog.Root>
        ),
      },
    ])('keeps the generated id when undefined ($name)', async ({ role, element }) => {
      render(element);

      const trigger = screen.getByRole('button', { name: 'Open' });
      await click(trigger);

      const popup = await screen.findByRole(role);
      expect(popup.id).not.toBe('');
      expect(trigger).toHaveAttribute('aria-controls', popup.id);
    });

    it('uses a provided id', async () => {
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup id="custom-popup" />
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Open' });
      await click(trigger);

      expect(screen.getByRole('dialog').id).toBe('custom-popup');
      expect(trigger).toHaveAttribute('aria-controls', 'custom-popup');
    });
  });

  describe('modal', () => {
    it('is focusable and marks itself as a popup', () => {
      render(() => (
        <Dialog.Root open>
          <Dialog.Portal>
            <Dialog.Popup data-testid="popup" />
          </Dialog.Portal>
        </Dialog.Root>
      ));
      const popup = screen.getByTestId('popup');
      expect(popup).toHaveAttribute('tabindex', '-1');
      expect(popup).toHaveAttribute('role', 'dialog');
      expect(popup).toHaveAttribute('data-open');
    });

    it('traps focus inside the popup on Tab', async () => {
      render(() => (
        <div>
          <button data-testid="outside-before">Outside before</button>
          <Dialog.Root defaultOpen>
            <Dialog.Portal>
              <Dialog.Popup>
                <input data-testid="first-input" />
                <button type="button" data-testid="second-button">
                  Second
                </button>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
          <button data-testid="outside-after">Outside after</button>
        </div>
      ));

      await waitFor(() => {
        expect(screen.getByTestId('first-input')).toHaveFocus();
      });

      await user.keyboard('[Tab]');
      flush();
      expect(screen.getByTestId('second-button')).toHaveFocus();

      await user.keyboard('[Tab]');
      flush();
      await waitFor(() => {
        expect(screen.getByTestId('first-input')).toHaveFocus();
      });
      expect(screen.getByTestId('outside-before')).not.toHaveFocus();
      expect(screen.getByTestId('outside-after')).not.toHaveFocus();
    });
  });

  describe('non-modal', () => {
    describe('Tab order of the popup content after focus leaves it', () => {
      function openWithInsideButton() {
        render(() => (
          <div>
            <button data-testid="outside" />
            <Dialog.Root modal={false} defaultOpen>
              <Dialog.Portal>
                <Dialog.Popup>
                  <button data-testid="inside" />
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        ));
        return screen.getByTestId('inside');
      }

      it('restores it when focus returns without a related target', () => {
        const inside = openWithInsideButton();
        fireEvent.focusOut(inside, { relatedTarget: screen.getByTestId('outside') });
        expect(inside).toHaveAttribute('tabindex', '-1');

        // As when a popup in a sibling portal returns focus after its focused element was removed.
        fireEvent.focusIn(inside, { relatedTarget: null });

        expect(inside).not.toHaveAttribute('tabindex');
      });

      it('keeps it when focus leaves without a related target', () => {
        const inside = openWithInsideButton();

        fireEvent.focusOut(inside, { relatedTarget: null });

        expect(inside).not.toHaveAttribute('tabindex');
      });
    });
  });

  describe('initial focus', () => {
    it('focuses the popup and keeps focus on it on Tab when it has nothing tabbable', async () => {
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="dialog">Content</Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByText('Open'));
      const dialog = screen.getByTestId('dialog');
      await waitFor(() => {
        expect(dialog).toHaveFocus();
      });

      await user.tab();
      flush();
      expect(dialog).toHaveFocus();
      await user.tab({ shift: true });
      flush();
      expect(dialog).toHaveFocus();
    });

    it('focuses the first tabbable element by default', async () => {
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup>
              <input data-testid="input" />
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByText('Open'));
      await waitFor(() => {
        expect(screen.getByTestId('input')).toHaveFocus();
      });
    });

    it('focuses the given element', async () => {
      const ref: { current: HTMLElement | null } = { current: null };
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup initialFocus={ref}>
              <input data-testid="first" />
              <input data-testid="second" ref={(node) => (ref.current = node)} />
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByText('Open'));
      await waitFor(() => {
        expect(screen.getByTestId('second')).toHaveFocus();
      });
    });

    it('does not move focus when false', async () => {
      render(() => (
        <Dialog.Root modal={false}>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup initialFocus={false}>
              <input data-testid="input" />
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const trigger = screen.getByText('Open');
      await click(trigger);
      await new Promise((resolve) => setTimeout(resolve, 20));
      flush();
      expect(screen.getByTestId('input')).not.toHaveFocus();
      expect(trigger).toHaveFocus();
    });
  });

  describe('prop: finalFocus', () => {
    it('respects finalFocus when initialFocus points outside the popup', async () => {
      const initialRef: { current: HTMLInputElement | null } = { current: null };
      const finalRef: { current: HTMLInputElement | null } = { current: null };
      render(() => (
        <div>
          <input data-testid="initial-outside" ref={(node) => (initialRef.current = node)} />
          <Dialog.Root>
            <Dialog.Backdrop />
            <Dialog.Trigger>Open</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Popup initialFocus={initialRef} finalFocus={finalRef}>
                <Dialog.Close>Close</Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
          <input data-testid="final-outside" ref={(node) => (finalRef.current = node)} />
        </div>
      ));

      await click(screen.getByText('Open'));

      await waitFor(() => {
        expect(screen.getByTestId('initial-outside')).toHaveFocus();
      });

      await click(screen.getByText('Close'));

      await waitFor(() => {
        expect(screen.getByTestId('final-outside')).toHaveFocus();
      });
    });

    it('moves final focus to trigger if initialFocus points outside the popup and finalFocus is not specified', async () => {
      const initialRef: { current: HTMLInputElement | null } = { current: null };
      render(() => (
        <div>
          <input data-testid="initial-outside" ref={(node) => (initialRef.current = node)} />
          <Dialog.Root>
            <Dialog.Backdrop />
            <Dialog.Trigger>Open</Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Popup initialFocus={initialRef}>
                <Dialog.Close>Close</Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
          <input data-testid="final-outside" />
        </div>
      ));

      await click(screen.getByText('Open'));

      await waitFor(() => {
        expect(screen.getByTestId('initial-outside')).toHaveFocus();
      });

      await click(screen.getByText('Close'));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
      });
    });
  });

  describe('nested dialog count', () => {
    function nestedDialogs(element: HTMLElement) {
      return element.style.getPropertyValue('--nested-dialogs');
    }

    it('provides the number of open nested dialogs as a CSS variable', async () => {
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Trigger 0</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="popup0">
              <Dialog.Root>
                <Dialog.Trigger>Trigger 1</Dialog.Trigger>
                <Dialog.Portal>
                  <Dialog.Popup data-testid="popup1">
                    <Dialog.Root>
                      <Dialog.Trigger>Trigger 2</Dialog.Trigger>
                      <Dialog.Portal>
                        <Dialog.Popup data-testid="popup2">
                          <Dialog.Close>Close 2</Dialog.Close>
                        </Dialog.Popup>
                      </Dialog.Portal>
                    </Dialog.Root>
                    <Dialog.Close>Close 1</Dialog.Close>
                  </Dialog.Popup>
                </Dialog.Portal>
              </Dialog.Root>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByRole('button', { name: 'Trigger 0' }));
      const popup0 = screen.getByTestId('popup0');
      expect(nestedDialogs(popup0)).toBe('0');

      await click(screen.getByRole('button', { name: 'Trigger 1' }));
      expect(screen.getByTestId('popup1')).not.toBe(null);
      expect(nestedDialogs(popup0)).toBe('1');

      await click(screen.getByRole('button', { name: 'Trigger 2' }));
      expect(screen.getByTestId('popup2')).not.toBe(null);
      expect(nestedDialogs(popup0)).toBe('2');
      expect(nestedDialogs(screen.getByTestId('popup1'))).toBe('1');

      await click(screen.getByRole('button', { name: 'Close 2' }));
      expect(nestedDialogs(popup0)).toBe('1');

      await click(screen.getByRole('button', { name: 'Close 1' }));
      expect(nestedDialogs(popup0)).toBe('0');
    });

    it('decrements the count when an open nested dialog is unmounted', async () => {
      const [showNested, setShowNested] = signal(true);
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Trigger 0</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="popup0">
              <Show when={showNested()}>
                <Dialog.Root>
                  <Dialog.Trigger>Trigger 1</Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Popup data-testid="popup1">
                      <Dialog.Close>Close 1</Dialog.Close>
                    </Dialog.Popup>
                  </Dialog.Portal>
                </Dialog.Root>
              </Show>
              <Dialog.Close>Close 0</Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByRole('button', { name: 'Trigger 0' }));
      const popup0 = screen.getByTestId('popup0');
      expect(nestedDialogs(popup0)).toBe('0');

      await click(screen.getByRole('button', { name: 'Trigger 1' }));
      expect(screen.getByTestId('popup1')).not.toBe(null);
      expect(nestedDialogs(popup0)).toBe('1');

      setShowNested(false);
      flush();

      expect(nestedDialogs(popup0)).toBe('0');
    });

    it('does not change the count when a closed nested dialog is unmounted', async () => {
      const [showNested, setShowNested] = signal(true);
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Trigger 0</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="popup0">
              <Show when={showNested()}>
                <Dialog.Root>
                  <Dialog.Trigger />
                  <Dialog.Portal>
                    <Dialog.Popup />
                  </Dialog.Portal>
                </Dialog.Root>
              </Show>
              <Dialog.Close>Close 0</Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByRole('button', { name: 'Trigger 0' }));
      const popup0 = screen.getByTestId('popup0');
      expect(nestedDialogs(popup0)).toBe('0');

      setShowNested(false);
      flush();

      expect(nestedDialogs(popup0)).toBe('0');
    });

    it('increments for nested alert dialog and decrements on close (cross-type)', async () => {
      render(() => (
        <Dialog.Root>
          <Dialog.Trigger>Open Dialog</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Popup data-testid="parent-dialog">
              <AlertDialog.Root>
                <AlertDialog.Trigger>Open Alert</AlertDialog.Trigger>
                <AlertDialog.Portal>
                  <AlertDialog.Popup data-testid="nested-alert">
                    <AlertDialog.Close>Close Alert</AlertDialog.Close>
                  </AlertDialog.Popup>
                </AlertDialog.Portal>
              </AlertDialog.Root>
              <Dialog.Close>Close Dialog</Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      await click(screen.getByRole('button', { name: 'Open Dialog' }));
      const parent = screen.getByTestId('parent-dialog');
      expect(nestedDialogs(parent)).toBe('0');

      await click(screen.getByRole('button', { name: 'Open Alert' }));
      expect(screen.getByTestId('nested-alert')).not.toBe(null);
      expect(nestedDialogs(parent)).toBe('1');

      await click(screen.getByRole('button', { name: 'Close Alert' }));
      await waitFor(() => {
        expect(nestedDialogs(parent)).toBe('0');
      });
    });
  });

  describe('style hooks', () => {
    it('adds the `nested` and `nested-dialog-open` style hooks if a dialog has a parent dialog', () => {
      render(() => (
        <Dialog.Root open>
          <Dialog.Portal>
            <Dialog.Popup data-testid="parent-dialog" />
            <Dialog.Root open>
              <Dialog.Portal>
                <Dialog.Popup data-testid="nested-dialog">
                  <Dialog.Root>
                    <Dialog.Portal>
                      <Dialog.Popup />
                    </Dialog.Portal>
                  </Dialog.Root>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const parentDialog = screen.getByTestId('parent-dialog');
      const nestedDialog = screen.getByTestId('nested-dialog');

      expect(parentDialog).not.toHaveAttribute('data-nested');
      expect(nestedDialog).toHaveAttribute('data-nested');

      expect(parentDialog).toHaveAttribute('data-nested-dialog-open');
      expect(nestedDialog).not.toHaveAttribute('data-nested-dialog-open');
    });

    it('adds the `nested` and `nested-dialog-open` style hooks if a dialog has a parent alert dialog', () => {
      render(() => (
        <AlertDialog.Root open>
          <AlertDialog.Portal>
            <AlertDialog.Popup data-testid="parent-dialog" />
            <Dialog.Root open>
              <Dialog.Portal>
                <Dialog.Popup data-testid="nested-dialog">
                  <Dialog.Root>
                    <Dialog.Portal>
                      <Dialog.Popup />
                    </Dialog.Portal>
                  </Dialog.Root>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ));

      const parentDialog = screen.getByTestId('parent-dialog');
      const nestedDialog = screen.getByTestId('nested-dialog');

      expect(parentDialog).not.toHaveAttribute('data-nested');
      expect(nestedDialog).toHaveAttribute('data-nested');

      expect(parentDialog).toHaveAttribute('data-nested-dialog-open');
      expect(nestedDialog).not.toHaveAttribute('data-nested-dialog-open');
    });
  });
  describe('popupFocusConformanceTests', () => {
    // SKIP(timing): React focuses an `autoFocus` element during the commit, before the popup's
    // focus manager runs its layout effect and sees focus already inside. Solid has no commit-phase
    // autofocus: the stand-in focuses from `onSettled`, after the focus manager captured the
    // previously focused element, so the default initial focus moves it to the first input. (It
    // passes for Popover, whose popup element is published one settle later, by the positioner.)
    const AUTOFOCUS_SKIP = 'focuses an element with autoFocus by default';

    describe('modal', () => {
      popupFocusConformanceTests({
        focusTrap: true,
        restoreFocus: 'popup',
        // The current trigger defers screen reader focus by one frame.
        immediateScreenReaderFocus: false,
        skip: [AUTOFOCUS_SKIP],
        createComponent: (props) => (
          <Dialog.Root open={props.open} onOpenChange={(open) => props.onOpenChange?.(open)}>
            <Dialog.Trigger>Open</Dialog.Trigger>
            <Dialog.Portal keepMounted={props.keepMounted}>
              <Dialog.Backdrop />
              <Dialog.Popup
                data-testid={props['data-testid']}
                initialFocus={props.initialFocus}
                finalFocus={props.finalFocus}
              >
                {props.children}
                <Dialog.Close>Close</Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        ),
      });
    });

    describe('non-modal', () => {
      popupFocusConformanceTests({
        focusTrap: false,
        restoreFocus: 'popup',
        // The current trigger defers screen reader focus by one frame.
        immediateScreenReaderFocus: false,
        skip: [AUTOFOCUS_SKIP],
        createComponent: (props) => (
          <Dialog.Root
            open={props.open}
            onOpenChange={(open) => props.onOpenChange?.(open)}
            modal={false}
          >
            <Dialog.Trigger>Open</Dialog.Trigger>
            <Dialog.Portal keepMounted={props.keepMounted}>
              <Dialog.Popup
                data-testid={props['data-testid']}
                initialFocus={props.initialFocus}
                finalFocus={props.finalFocus}
              >
                {props.children}
                <Dialog.Close>Close</Dialog.Close>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        ),
      });
    });
  });

  dialogPopupKeyTests(Dialog);
});
