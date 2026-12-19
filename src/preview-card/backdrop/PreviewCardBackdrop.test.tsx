// Port of packages/react/src/preview-card/backdrop/PreviewCardBackdrop.test.tsx
//
// Solid: rewritten against `test-utils`; `user.hover` becomes mouse events. The 'conformance'
// block (element, ref, class, style, render function) stays alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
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

  describe('conformance', () => {
    function renderBackdrop(props: PreviewCard.Backdrop.Props) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Backdrop data-testid="backdrop" {...props} />
        </PreviewCard.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderBackdrop({ ref });
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop).toBeInstanceOf(window.HTMLDivElement);
      expect(backdrop).toHaveAttribute('role', 'presentation');
      expect(ref).toHaveBeenCalledWith(backdrop);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderBackdrop({
        class: (state) => (state.open ? 'is-open' : 'is-closed'),
        style: { color: 'red' },
      });
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop).toHaveClass('is-open');
      expect(backdrop.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderBackdrop({
        render: (props, state) => <section {...props} data-state-open={String(state.open)} />,
      });
      const backdrop = screen.getByTestId('backdrop');
      expect(backdrop.tagName).toBe('SECTION');
      expect(backdrop).toHaveAttribute('data-state-open', 'true');
    });
  });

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
