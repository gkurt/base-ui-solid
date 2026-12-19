// Port of packages/react/src/alert-dialog/root/AlertDialogRoot.test.tsx
// `popupConformanceTests`, `popupDismissConformanceTests` and `detachedTriggersConformanceTests`
// run from `test/` (their headers list what they drop).
// Dropped: 'does not re-render inactive detached triggers when the popup opens and closes' (React
// render counts; Solid components run once).
// Solid: `useState` becomes signals, `act` becomes `flush`.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { flush, render, screen, within } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { AlertDialog } from '..';
import { useDialogRootContext } from '../../dialog/root/DialogRootContext';
import { dialogRootSharedTests } from '../../../test/dialogRootSharedTests';
import { popupConformanceTests } from '../../../test/popupConformanceTests';
import type { PopupTestConfig } from '../../../test/popupConformanceTests';
import { popupDismissConformanceTests } from '../../../test/popupDismissConformanceTests';
import { detachedTriggersConformanceTests } from '../../../test/detachedTriggersConformanceTests';

async function flushMicrotasks() {
  for (let i = 0; i < 3; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  flush();
}

describe('<AlertDialog.Root />', () => {
  const popupConfig: PopupTestConfig = {
    createComponent: (props) => (
      <AlertDialog.Root {...props.root}>
        <AlertDialog.Trigger {...props.trigger}>Open dialog</AlertDialog.Trigger>
        <AlertDialog.Portal {...props.portal}>
          <AlertDialog.Popup {...props.popup}>Dialog</AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    ),
    render,
    triggerMouseAction: 'click',
    expectedPopupRole: 'alertdialog',
    modal: true,
    expectedAriaHasPopupValue: 'dialog',
  };

  popupConformanceTests(popupConfig);

  popupDismissConformanceTests({
    ...popupConfig,
    outsidePressEvent: false,
    // A modal dialog ignores presses outside its backdrop anyway.
    getOutsideTarget: () => document.querySelector('[role="presentation"]')!,
  });

  const user = userEvent.setup();
  async function click(element: Element) {
    await user.click(element);
    flush();
  }

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  dialogRootSharedTests({ parts: AlertDialog, popupRole: 'alertdialog' });

  it('ARIA attributes', () => {
    render(() => (
      <AlertDialog.Root open>
        <AlertDialog.Trigger />
        <AlertDialog.Portal>
          <AlertDialog.Backdrop />
          <AlertDialog.Popup>
            <AlertDialog.Title>title text</AlertDialog.Title>
            <AlertDialog.Description>description text</AlertDialog.Description>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    ));

    const popup = screen.queryByRole('alertdialog');
    expect(popup).not.toBe(null);

    expect(screen.getByText('title text').getAttribute('id')).toBe(
      popup?.getAttribute('aria-labelledby'),
    );
    expect(screen.getByText('description text').getAttribute('id')).toBe(
      popup?.getAttribute('aria-describedby'),
    );
  });

  it('synchronizes trigger ARIA attributes when initially open with a handle', () => {
    const handle = AlertDialog.createHandle();

    render(() => (
      <AlertDialog.Root handle={handle} defaultOpen defaultTriggerId="trigger">
        <AlertDialog.Trigger id="trigger">Open</AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Popup>Dialog</AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    ));

    const trigger = screen.getByText('Open');
    const popup = screen.getByRole('alertdialog');

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));
  });

  it('synchronizes detached trigger ARIA attributes when initially open with a handle', () => {
    const handle = AlertDialog.createHandle();

    render(() => (
      <>
        <AlertDialog.Trigger handle={handle} id="trigger">
          Open
        </AlertDialog.Trigger>
        <AlertDialog.Root handle={handle} defaultOpen defaultTriggerId="trigger">
          <AlertDialog.Portal>
            <AlertDialog.Popup>Dialog</AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      </>
    ));

    const trigger = screen.getByText('Open');
    const popup = screen.getByRole('alertdialog');

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));
    expect(handle.isOpen).toBe(true);
  });

  it('renders a viewport', () => {
    render(() => (
      <AlertDialog.Root open>
        <AlertDialog.Portal>
          <AlertDialog.Viewport data-testid="viewport">
            <AlertDialog.Popup>Dialog</AlertDialog.Popup>
          </AlertDialog.Viewport>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    ));

    expect(screen.getByTestId('viewport')).toContainElement(screen.getByRole('alertdialog'));
  });

  describe('prop: onOpenChange', () => {
    it('does not close when the backdrop is clicked', async () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <AlertDialog.Root defaultOpen onOpenChange={handleOpenChange}>
          <AlertDialog.Trigger>Open</AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Popup>
              <AlertDialog.Close>Close</AlertDialog.Close>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ));

      await click(screen.getByRole('presentation', { hidden: true }));

      expect(handleOpenChange.mock.calls.length).toBe(0);
      expect(screen.queryByRole('alertdialog')).not.toBe(null);
    });

    it('keeps the trigger data-popup-open attribute and handle.isOpen when a controlled close is vetoed', async () => {
      const handle = AlertDialog.createHandle();

      function TestCase() {
        const [open, setOpen] = signal(false);

        return (
          <AlertDialog.Root
            handle={handle}
            open={open()}
            onOpenChange={(nextOpen) => {
              if (nextOpen) {
                setOpen(true);
              }
            }}
          >
            <AlertDialog.Trigger>Open</AlertDialog.Trigger>
            <AlertDialog.Portal>
              <AlertDialog.Popup>
                <AlertDialog.Title>Confirm</AlertDialog.Title>
                <AlertDialog.Close>Cancel</AlertDialog.Close>
              </AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        );
      }

      render(() => <TestCase />);

      const trigger = screen.getByRole('button', { name: 'Open' });
      await click(trigger);

      await screen.findByRole('alertdialog');
      expect(trigger).toHaveAttribute('data-popup-open');
      expect(handle.isOpen).toBe(true);

      await click(screen.getByRole('button', { name: 'Cancel' }));

      expect(screen.getByRole('alertdialog')).toHaveAttribute('data-open');
      expect(trigger).toHaveAttribute('data-popup-open');
      expect(handle.isOpen).toBe(true);
    });
  });

  describe('handle-backed roots', () => {
    it('rewires the trigger and keeps pointer dismissal disabled after the root remounts while open', async () => {
      const testDialog = AlertDialog.createHandle();

      function App() {
        const [mounted, setMounted] = signal(true);

        return (
          <div>
            <AlertDialog.Trigger handle={testDialog} id="trigger">
              Trigger
            </AlertDialog.Trigger>
            <Show when={!mounted()}>
              <button type="button" onClick={() => setMounted(true)}>
                Remount root
              </button>
            </Show>

            <Show when={mounted()}>
              <AlertDialog.Root handle={testDialog}>
                <AlertDialog.Portal>
                  <AlertDialog.Popup>
                    Alert dialog content
                    <button type="button" onClick={() => setMounted(false)}>
                      Unmount root
                    </button>
                  </AlertDialog.Popup>
                </AlertDialog.Portal>
              </AlertDialog.Root>
            </Show>
          </div>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      await click(trigger);

      let popup = await screen.findByRole('alertdialog');
      expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));

      await click(within(popup).getByRole('button', { name: 'Unmount root' }));
      expect(screen.queryByRole('alertdialog')).toBe(null);

      await click(screen.getByRole('button', { name: 'Remount root' }));
      expect(screen.queryByRole('alertdialog')).toBe(null);

      await click(trigger);

      popup = await screen.findByRole('alertdialog');
      expect(trigger.getAttribute('aria-controls')).toBe(popup.getAttribute('id'));

      await click(screen.getByRole('presentation', { hidden: true }));
      await flushMicrotasks();

      expect(screen.queryByRole('alertdialog')).not.toBe(null);
      expect(testDialog.isOpen).toBe(true);
    });

    it('enforces alert dialog state for handle-backed roots', async () => {
      const handle = AlertDialog.createHandle();

      render(() => (
        <>
          <AlertDialog.Trigger handle={handle}>Open</AlertDialog.Trigger>
          <AlertDialog.Root handle={handle}>
            <AlertDialogState data-testid="alert-dialog-state" />
            <AlertDialog.Portal>
              <AlertDialog.Popup>Content</AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        </>
      ));

      expect(screen.getByTestId('alert-dialog-state')).toHaveAttribute('data-modal', 'true');
      expect(screen.getByTestId('alert-dialog-state')).toHaveAttribute(
        'data-disable-pointer-dismissal',
        'true',
      );
      expect(screen.getByTestId('alert-dialog-state')).toHaveAttribute('data-role', 'alertdialog');

      await click(screen.getByRole('button', { name: 'Open' }));

      expect(await screen.findByRole('alertdialog')).not.toBe(null);
      expect(handle.isOpen).toBe(true);

      await click(screen.getByRole('presentation', { hidden: true }));
      await flushMicrotasks();

      expect(screen.queryByRole('alertdialog')).not.toBe(null);
      expect(handle.isOpen).toBe(true);
    });
  });

  // Upstream skips this in jsdom; it only checks the internal backdrop, which jsdom renders too.
  describe('modality', () => {
    it('makes other interactive elements on the page inert when a modal dialog is open', () => {
      render(() => (
        <AlertDialog.Root defaultOpen>
          <AlertDialog.Trigger>Open Dialog</AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Popup>
              <AlertDialog.Close>Close Dialog</AlertDialog.Close>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ));

      expect(screen.getByRole('presentation', { hidden: true })).not.toBe(null);
    });
  });

  detachedTriggersConformanceTests({
    createHandle: AlertDialog.createHandle,
    Root: AlertDialog.Root,
    Trigger: AlertDialog.Trigger,
    Portal: AlertDialog.Portal,
    Popup: AlertDialog.Popup,
    Close: AlertDialog.Close,
    openInteractions: ['click'],
    ariaExpanded: true,
    throwOnMissingTrigger: false,
  });
});

function AlertDialogState(props: JSX.HTMLAttributes<HTMLDivElement>) {
  const store = useDialogRootContext();
  const modal = store.useState('modal');
  const disablePointerDismissal = store.useState('disablePointerDismissal');
  const role = store.useState('role');

  return (
    <div
      {...props}
      data-modal={String(modal())}
      data-disable-pointer-dismissal={String(disablePointerDismissal())}
      data-role={role()}
    />
  );
}
