// Port of packages/react/src/dialog/portal/DialogPortal.test.tsx
// Dropped: the React Suspense case.
import { describe, expect, it, vi } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { Errored } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { Dialog } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Dialog.Portal />', () => {
  describeConformance((props) => <Dialog.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Dialog.Root open>{node()}</Dialog.Root>);
    },
  }));

  portalConformanceTests({
    render,
    exhaustive: true,
    createComponent: (props) => (
      <Dialog.Root open>
        <Dialog.Portal {...props.portal}>
          <Dialog.Popup data-testid="popup">{props.children}</Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ),
  });

  it('throws a descriptive error when a portaled part is rendered without <Dialog.Portal>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Dialog.Root open>
            <Dialog.Viewport />
          </Dialog.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent('<Dialog.Portal> is missing.');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('renders its content into the body and forwards its ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Dialog.Root open>
        <Dialog.Portal ref={(node: HTMLDivElement) => (element = node)}>
          <Dialog.Popup data-testid="popup" />
        </Dialog.Portal>
      </Dialog.Root>
    ));

    expect(element).toBeInstanceOf(HTMLDivElement);
    expect(element!.parentElement).toBe(document.body);
    expect(element).toContain(screen.getByTestId('popup'));
  });

  it('renders into a custom container', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    render(() => (
      <Dialog.Root open>
        <Dialog.Portal container={container}>
          <Dialog.Popup data-testid="popup" />
        </Dialog.Portal>
      </Dialog.Root>
    ));

    expect(container).toContain(screen.getByTestId('popup'));
    container.remove();
  });

  describe('prop: keepMounted', () => {
    it('keeps the popup in the DOM, hidden, while closed', () => {
      const [open, setOpen] = signal(false);
      render(() => (
        <Dialog.Root open={open()}>
          <Dialog.Portal keepMounted>
            <Dialog.Popup data-testid="popup" />
          </Dialog.Portal>
        </Dialog.Root>
      ));

      expect(screen.getByTestId('popup')).toHaveAttribute('hidden');

      setOpen(true);
      flush();
      expect(screen.getByTestId('popup')).not.toHaveAttribute('hidden');

      setOpen(false);
      flush();
      expect(screen.getByTestId('popup')).toHaveAttribute('hidden');
    });

    it('unmounts the popup while closed when false', () => {
      const [open, setOpen] = signal(true);
      render(() => (
        <Dialog.Root open={open()}>
          <Dialog.Portal>
            <Dialog.Popup data-testid="popup" />
          </Dialog.Portal>
        </Dialog.Root>
      ));

      expect(screen.getByTestId('popup')).not.toBe(null);
      setOpen(false);
      flush();
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });
});
