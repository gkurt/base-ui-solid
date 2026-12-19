// Port of packages/react/src/dialog/trigger/DialogTrigger.test.tsx
// The custom element case uses the `render` function form instead of a React element.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { flush, render, screen } from 'test-utils';
import { Errored } from 'solid-js';
import { Dialog } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Dialog.Trigger />', () => {
  describeConformance((props) => <Dialog.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render: (node) => {
      return render(() => (
        <Dialog.Root open modal={false}>
          {node()}
        </Dialog.Root>
      ));
    },
  }));

  const user = userEvent.setup();

  it('throws a descriptive error without a root or handle', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Dialog.Trigger />
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        '<Dialog.Trigger> must be used within <Dialog.Root> or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('forwards its ref and renders a button with dialog ARIA', () => {
    let element: HTMLElement | undefined;
    render(() => (
      <Dialog.Root>
        <Dialog.Trigger ref={(node: HTMLElement) => (element = node)}>Open</Dialog.Trigger>
      </Dialog.Root>
    ));
    const trigger = screen.getByRole('button');
    expect(element).toBe(trigger);
    expect(trigger).toHaveAttribute('type', 'button');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');
    expect(trigger).not.toHaveAttribute('data-popup-open');
  });

  describe('prop: disabled', () => {
    it('disables the dialog', async () => {
      render(() => (
        <Dialog.Root modal={false}>
          <Dialog.Trigger disabled />
          <Dialog.Portal>
            <Dialog.Backdrop />
            <Dialog.Popup>
              <Dialog.Title>title text</Dialog.Title>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const trigger = screen.getByRole('button');
      expect(trigger).toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('data-disabled');

      await user.click(trigger);
      flush();
      expect(screen.queryByText('title text')).toBe(null);

      await user.keyboard('[Tab]');
      expect(document.activeElement).not.toBe(trigger);
    });

    it('custom element', async () => {
      render(() => (
        <Dialog.Root modal={false}>
          <Dialog.Trigger disabled render={(props) => <span {...props} />} nativeButton={false} />
          <Dialog.Portal>
            <Dialog.Backdrop />
            <Dialog.Popup>
              <Dialog.Title>title text</Dialog.Title>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const trigger = screen.getByRole('button');
      expect(trigger).not.toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('data-disabled');
      expect(trigger).toHaveAttribute('aria-disabled', 'true');

      await user.click(trigger);
      flush();
      expect(screen.queryByText('title text')).toBe(null);

      await user.keyboard('[Tab]');
      expect(document.activeElement).not.toBe(trigger);
    });
  });
});
