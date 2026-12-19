// Port of packages/react/src/dialog/viewport/DialogViewport.test.tsx
// `setProps` becomes a signal.
import { describe, expect, it } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Dialog } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Dialog.Viewport />', () => {
  describeConformance((props) => <Dialog.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) => {
      return render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>
            {node()}
            <Dialog.Popup />
          </Dialog.Portal>
        </Dialog.Root>
      ));
    },
  }));

  it('renders only when the dialog is mounted by default', () => {
    function App() {
      const [open, setOpen] = signal(false);
      return (
        <Dialog.Root open={open()} onOpenChange={setOpen} modal={false}>
          <Dialog.Trigger>Open</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Viewport data-testid="viewport">
              <Dialog.Popup data-testid="popup">Content</Dialog.Popup>
            </Dialog.Viewport>
          </Dialog.Portal>
        </Dialog.Root>
      );
    }

    render(() => <App />);

    expect(screen.queryByTestId('viewport')).toBe(null);

    fireEvent.click(screen.getByText('Open'));

    expect(screen.getByTestId('viewport')).not.toBe(null);
    expect(screen.getByTestId('viewport')).toContain(screen.getByTestId('popup'));
    expect(screen.getByTestId('viewport')).toHaveAttribute('role', 'presentation');
    expect(screen.getByTestId('viewport')).toHaveAttribute('data-open');
  });

  it('stays mounted when used within a keepMounted portal', () => {
    const [open, setOpen] = signal(true);
    render(() => (
      <Dialog.Root open={open()} modal={false}>
        <Dialog.Portal keepMounted>
          <Dialog.Viewport data-testid="viewport">
            <Dialog.Popup>Content</Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    ));

    expect(screen.getByTestId('viewport')).not.toBe(null);

    setOpen(false);
    flush();

    expect(screen.getByTestId('viewport')).not.toBe(null);
    expect(screen.getByTestId('viewport')).toHaveAttribute('data-closed');
    expect(screen.getByTestId('viewport').style.pointerEvents).toBe('none');
  });

  it('marks nested dialogs and open nested dialogs', () => {
    render(() => (
      <Dialog.Root open>
        <Dialog.Portal>
          <Dialog.Viewport data-testid="parent-viewport">
            <Dialog.Popup>
              <Dialog.Root open>
                <Dialog.Portal>
                  <Dialog.Viewport data-testid="child-viewport">
                    <Dialog.Popup>Child</Dialog.Popup>
                  </Dialog.Viewport>
                </Dialog.Portal>
              </Dialog.Root>
            </Dialog.Popup>
          </Dialog.Viewport>
        </Dialog.Portal>
      </Dialog.Root>
    ));

    expect(screen.getByTestId('parent-viewport')).toHaveAttribute('data-nested-dialog-open');
    expect(screen.getByTestId('parent-viewport')).not.toHaveAttribute('data-nested');
    expect(screen.getByTestId('child-viewport')).toHaveAttribute('data-nested');
  });
});
