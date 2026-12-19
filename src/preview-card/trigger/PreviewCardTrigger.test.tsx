// Port of packages/react/src/preview-card/trigger/PreviewCardTrigger.test.tsx
//
// Solid: rewritten against `test-utils`.
// Dropped: `beforeEach(resetBrowserPointer)` (browser-only).
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  flush();
}

describe('<PreviewCard.Trigger />', () => {
  describeConformance((props) => <PreviewCard.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLAnchorElement,
    render(node) {
      return render(() => <PreviewCard.Root open>{node()}</PreviewCard.Root>);
    },
  }));


  it('throws without PreviewCard.Root or a handle', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <PreviewCard.Trigger />)).toThrow(
        '<PreviewCard.Trigger> must be either used within a <PreviewCard.Root> component or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('stays closed when focus returns to the trigger after leaving the window, once the card has unmounted', async () => {
    const user = userEvent.setup();
    render(() => (
      <PreviewCard.Root>
        <PreviewCard.Trigger href="#" delay={0}>
          Trigger
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Positioner>
            <PreviewCard.Popup data-testid="popup">Content</PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ));
    const trigger = screen.getByRole('link', { name: 'Trigger' });

    await user.keyboard('[Tab]');
    flush();
    expect(trigger).toHaveFocus();
    await waitFor(() => {
      expect(screen.queryByTestId('popup')).not.toBe(null);
    });

    await user.keyboard('[Escape]');
    flush();
    await waitFor(() => {
      expect(screen.queryByTestId('popup')).toBe(null);
    });

    // Leaving the window blurs the trigger, then the window, while the trigger stays the active
    // element; coming back focuses the window, then the trigger.
    fireEvent.blur(trigger);
    fireEvent.blur(window);
    fireEvent.focus(window);
    fireEvent.focus(trigger);
    await wait(50);

    expect(screen.queryByTestId('popup')).toBe(null);
  });
});
