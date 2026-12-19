// Port of packages/react/src/preview-card/backdrop/PreviewCardBackdrop.test.tsx
//
// Solid: rewritten against `test-utils`; `user.hover` becomes mouse events.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<PreviewCard.Backdrop />', () => {
  describeConformance((props) => <PreviewCard.Backdrop {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <PreviewCard.Root open>{node()}</PreviewCard.Root>);
    },
  }));


  it('sets `pointer-events: none` style', async () => {
    render(() => (
      <PreviewCard.Root>
        <PreviewCard.Trigger delay={0} closeDelay={0}>
          Open
        </PreviewCard.Trigger>
        <PreviewCard.Portal>
          <PreviewCard.Backdrop data-testid="backdrop" />
          <PreviewCard.Positioner>
            <PreviewCard.Popup />
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ));

    const trigger = screen.getByText('Open');
    fireEvent.mouseEnter(trigger);
    fireEvent.mouseMove(trigger);

    await waitFor(() => {
      expect(screen.getByTestId('backdrop').style.pointerEvents).toBe('none');
    });
  });
});
