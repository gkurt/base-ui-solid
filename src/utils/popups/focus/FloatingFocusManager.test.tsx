// Solid-only tests for the port of packages/react/src/utils/popups/focus/FloatingFocusManager.tsx.
// Upstream covers it through the component suites (Dialog, Popover, Menu, ...), which are not
// ported yet, so the core behaviours are tested here against a `FloatingRootStore`.
import { describe, expect, it, vi } from 'vitest';
import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, screen, fireEvent, flush, waitFor } from 'test-utils';
import { signal, createElementRef } from '../../../base-utils/signal';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import { FloatingFocusManager } from './FloatingFocusManager';
import type { FloatingFocusManagerProps } from './FloatingFocusManager';
import { FloatingPortal } from '../portal/FloatingPortal';
import type { BaseUIChangeEventDetails } from '../../../internals/createBaseUIEventDetails';

type ManagerProps = Partial<Omit<FloatingFocusManagerProps, 'store' | 'children'>>;

function Popup(props: {
  reference: () => HTMLElement | undefined;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails<string>) => void;
  manager?: ManagerProps;
  portal?: boolean;
  children?: JSX.Element;
}) {
  const store = useFloatingRootStore({
    open: true,
    onOpenChange: (open, details) => props.onOpenChange?.(open, details),
    elements: {
      get anchor() {
        return props.reference() ?? null;
      },
    },
  });

  const content = () => (
    <FloatingFocusManager store={store} {...props.manager}>
      <div data-testid="popup" role="dialog" ref={(el) => store.set('positionerElement', el)}>
        {props.children ?? (
          <>
            <button data-testid="first">first</button>
            <button data-testid="last">last</button>
          </>
        )}
      </div>
    </FloatingFocusManager>
  );

  return props.portal ? <FloatingPortal>{content()}</FloatingPortal> : content();
}

function Harness(props: {
  manager?: ManagerProps;
  portal?: boolean;
  children?: JSX.Element;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails<string>) => void;
}) {
  const reference = createElementRef<HTMLButtonElement>();
  const [open, setOpen] = signal(false);
  return (
    <div>
      <button data-testid="reference" ref={reference.ref} onClick={() => setOpen((v) => !v)}>
        reference
      </button>
      <button data-testid="outside">outside</button>
      <button data-testid="close" onClick={() => setOpen(false)}>
        close
      </button>
      <Show when={open()}>
        <Popup
          reference={reference.el}
          manager={props.manager}
          portal={props.portal}
          onOpenChange={(value, details) => {
            props.onOpenChange?.(value, details);
            setOpen(value);
          }}
        >
          {props.children}
        </Popup>
      </Show>
    </div>
  );
}

function openPopup() {
  const reference = screen.getByTestId('reference');
  reference.focus();
  fireEvent.click(reference);
  flush();
}

describe('FloatingFocusManager', () => {
  describe('initialFocus', () => {
    it('focuses the first tabbable element on open', async () => {
      render(() => <Harness />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());
    });

    it('does not move focus when `false`', async () => {
      render(() => <Harness manager={{ initialFocus: false }} />);
      openPopup();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(screen.getByTestId('reference')).toHaveFocus();
    });

    it('focuses a ref target', async () => {
      const ref = { current: null as HTMLElement | null };
      render(() => <Harness manager={{ initialFocus: ref }} />);
      openPopup();
      ref.current = screen.getByTestId('last');
      await waitFor(() => expect(screen.getByTestId('last')).toHaveFocus());
    });

    it('focuses the popup itself when it has no tabbable content', async () => {
      render(() => (
        <Harness>
          <span>text</span>
        </Harness>
      ));
      openPopup();
      const popup = screen.getByTestId('popup');
      await waitFor(() => expect(popup).toHaveFocus());
      expect(popup).toHaveAttribute('tabindex', '0');
    });
  });

  describe('returnFocus', () => {
    it('returns focus to the reference on close', async () => {
      render(() => <Harness />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      fireEvent.click(screen.getByTestId('close'));
      await waitFor(() => expect(screen.getByTestId('reference')).toHaveFocus());
    });

    it('does not return focus when `false`', async () => {
      render(() => <Harness manager={{ returnFocus: false }} />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      fireEvent.click(screen.getByTestId('close'));
      await Promise.resolve();
      expect(screen.getByTestId('reference')).not.toHaveFocus();
    });

    it('returns focus to a ref target', async () => {
      const ref = { current: null as HTMLElement | null };
      render(() => <Harness manager={{ returnFocus: ref }} />);
      ref.current = screen.getByTestId('outside');
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      fireEvent.click(screen.getByTestId('close'));
      await waitFor(() => expect(screen.getByTestId('outside')).toHaveFocus());
    });
  });

  describe('modal', () => {
    it('renders inside focus guards that wrap focus', async () => {
      render(() => <Harness />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      const guards = document.querySelectorAll('[data-base-ui-focus-guard][data-type="inside"]');
      expect(guards).toHaveLength(2);

      (guards[1] as HTMLElement).focus();
      expect(screen.getByTestId('first')).toHaveFocus();

      (guards[0] as HTMLElement).focus();
      expect(screen.getByTestId('last')).toHaveFocus();
    });

    it('hides outside content from assistive technology while open', async () => {
      render(() => <Harness />);
      const outside = screen.getByTestId('outside');
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      expect(outside).toHaveAttribute('aria-hidden', 'true');
      expect(outside).toHaveAttribute('data-base-ui-inert');
      expect(screen.getByTestId('popup')).not.toHaveAttribute('aria-hidden');

      fireEvent.click(screen.getByTestId('close'));
      expect(outside).not.toHaveAttribute('aria-hidden');
      expect(outside).not.toHaveAttribute('data-base-ui-inert');
    });

    it('marks content outside a portaled popup with `aria-hidden` and the inert marker', async () => {
      render(() => <Harness portal />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      const appRoot = screen.getByTestId('outside').parentElement!.parentElement!;
      expect(appRoot).toHaveAttribute('aria-hidden', 'true');
      expect(appRoot).toHaveAttribute('data-base-ui-inert');

      fireEvent.click(screen.getByTestId('close'));
      expect(appRoot).not.toHaveAttribute('aria-hidden');
      expect(appRoot).not.toHaveAttribute('data-base-ui-inert');
    });

    it('stops Tab when the popup has no tabbable content', async () => {
      render(() => (
        <Harness>
          <span>text</span>
        </Harness>
      ));
      openPopup();
      await waitFor(() => expect(screen.getByTestId('popup')).toHaveFocus());

      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      screen.getByTestId('popup').dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('non-modal', () => {
    it('does not render guards or hide outside content without a portal', async () => {
      render(() => <Harness portal={false} manager={{ modal: false }} />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      expect(document.querySelectorAll('[data-base-ui-focus-guard]')).toHaveLength(0);
      expect(document.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
    });

    it('closes when focus moves outside', async () => {
      const onOpenChange = vi.fn();
      render(() => <Harness manager={{ modal: false }} onOpenChange={onOpenChange} />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      screen.getByTestId('outside').focus();
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(1));
      expect(onOpenChange.mock.calls[0][0]).toBe(false);
      expect(onOpenChange.mock.calls[0][1].reason).toBe('focus-out');
      flush();
      expect(screen.queryByTestId('popup')).toBe(null);
      // Focus moved somewhere else on purpose, so it is not returned.
      await Promise.resolve();
      expect(screen.getByTestId('outside')).toHaveFocus();
    });

    it('does not close on focus out when `closeOnFocusOut` is false', async () => {
      const onOpenChange = vi.fn();
      render(() => (
        <Harness manager={{ modal: false, closeOnFocusOut: false }} onOpenChange={onOpenChange} />
      ));
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      screen.getByTestId('outside').focus();
      await Promise.resolve();
      await Promise.resolve();
      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('renders inside and outside guards around a portaled popup', async () => {
      render(() => <Harness portal manager={{ modal: false }} />);
      openPopup();
      await waitFor(() => expect(screen.getByTestId('first')).toHaveFocus());

      expect(document.querySelectorAll('[data-base-ui-focus-guard][data-type="inside"]')).toHaveLength(
        2,
      );
      expect(
        document.querySelectorAll('[data-base-ui-focus-guard][data-type="outside"]'),
      ).toHaveLength(2);

      const portalNode = document.querySelector('[data-base-ui-portal]')!;
      const owner = document.querySelector(`[aria-owns="${portalNode.id}"]`);
      expect(owner).not.toBe(null);
      // Non-modal popups don't hide outside content.
      expect(screen.getByTestId('outside').closest('[aria-hidden="true"]')).toBe(null);
    });
  });
});
