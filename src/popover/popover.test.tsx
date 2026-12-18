import { fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Popover } from './index';
import { PreviewCard } from '../preview-card';

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function Basic(props: { onOpenChange?: any; openOnHover?: boolean; modal?: any }) {
  return (
    <>
      <Popover.Root onOpenChange={props.onOpenChange} modal={props.modal}>
        <Popover.Trigger openOnHover={props.openOnHover} delay={100}>
          Open
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner data-testid="positioner" side="top" sideOffset={8}>
            <Popover.Popup data-testid="popup">
              <Popover.Arrow data-testid="arrow" />
              <Popover.Title>T</Popover.Title>
              <Popover.Description>D</Popover.Description>
              <button>inside</button>
              <Popover.Close>Close</Popover.Close>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <button>outside</button>
    </>
  );
}

describe('Popover', () => {
  it('opens on click with aria wiring and data attributes', async () => {
    render(() => <Basic />);
    const trigger = screen.getByText('Open');
    fireEvent.click(trigger);
    const popup = screen.getByTestId('popup');
    expect(popup).toHaveAttribute('role', 'dialog');
    expect(popup).toHaveAttribute('aria-labelledby', screen.getByText('T').id);
    expect(popup).toHaveAttribute('aria-describedby', screen.getByText('D').id);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('data-popup-open');
    expect(trigger).toHaveAttribute('data-pressed');
    expect(screen.getByTestId('positioner')).toHaveAttribute('role', 'presentation');
    expect(screen.getByTestId('arrow')).toHaveAttribute('aria-hidden', 'true');
    // jsdom has no layout, so floating-ui may flip; just check the side is reported consistently.
    await waitFor(() => expect(popup).toHaveAttribute('data-side'));
    expect(screen.getByTestId('positioner').getAttribute('data-side')).toBe(popup.getAttribute('data-side'));
    expect(popup).toHaveAttribute('data-align', 'center');
  });

  it('toggles closed on second trigger click', async () => {
    render(() => <Basic />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.click(screen.getByText('Open'));
    await waitFor(() => expect(screen.queryByTestId('popup')).toBeNull());
  });

  it('closes on Escape and outside press with reasons', async () => {
    const onOpenChange = vi.fn();
    render(() => <Basic onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'escape-key' }));
    await waitFor(() => expect(screen.queryByTestId('popup')).toBeNull());
    fireEvent.click(screen.getByText('Open'));
    fireEvent.pointerDown(screen.getByText('outside'));
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'outside-press' }));
  });

  it('pressing inside does not close; Close button does', async () => {
    const onOpenChange = vi.fn();
    render(() => <Basic onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.pointerDown(screen.getByText('inside'));
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
    fireEvent.click(screen.getByText('Close'));
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'close-press' }));
  });

  it('cancel() prevents opening', () => {
    render(() => <Basic onOpenChange={(_: boolean, d: any) => d.cancel()} />);
    fireEvent.click(screen.getByText('Open'));
    expect(screen.queryByTestId('popup')).toBeNull();
  });

  it('openOnHover opens after the delay and closes on leave', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onOpenChange = vi.fn();
    render(() => <Basic openOnHover onOpenChange={onOpenChange} />);
    const trigger = screen.getByText('Open');
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    vi.advanceTimersByTime(50);
    expect(screen.queryByTestId('popup')).toBeNull();
    vi.advanceTimersByTime(60);
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
    expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.objectContaining({ reason: 'trigger-hover' }));
    expect(trigger).not.toHaveAttribute('data-pressed');
    fireEvent.pointerLeave(trigger, { pointerType: 'mouse' });
    vi.advanceTimersByTime(1);
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'trigger-hover' }));
  });

  it('non-modal popover closes when focus leaves it', () => {
    const onOpenChange = vi.fn();
    render(() => <Basic onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('Open'));
    fireEvent.focusOut(screen.getByText('inside'), { relatedTarget: screen.getByText('outside') });
    expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.objectContaining({ reason: 'focus-out' }));
  });
});

describe('PreviewCard', () => {
  it('opens on hover after 600ms by default and renders an anchor trigger', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(() => (
      <PreviewCard.Root>
        <PreviewCard.Trigger href="#x">Link</PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner>
            <PreviewCard.Popup data-testid="popup">Card</PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ));
    const trigger = screen.getByText('Link');
    expect(trigger.tagName).toBe('A');
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    vi.advanceTimersByTime(599);
    expect(screen.queryByTestId('popup')).toBeNull();
    vi.advanceTimersByTime(1);
    expect(screen.getByTestId('popup')).toHaveAttribute('data-open');
    expect(trigger).toHaveAttribute('data-popup-open');
  });

  it('opens on focus', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render(() => (
      <PreviewCard.Root>
        <PreviewCard.Trigger href="#x" delay={0}>
          Link
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner>
            <PreviewCard.Popup data-testid="popup">Card</PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ));
    fireEvent.focus(screen.getByText('Link'));
    vi.advanceTimersByTime(0);
    expect(screen.getByTestId('popup')).toBeInTheDocument();
  });
});
