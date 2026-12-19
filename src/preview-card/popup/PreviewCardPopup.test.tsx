// Port of packages/react/src/preview-card/popup/PreviewCardPopup.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`.
import { Errored } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<PreviewCard.Popup />', () => {
  describeConformance((props) => <PreviewCard.Popup {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>{node()}</PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderPopup(props: PreviewCard.Popup.Props) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup data-testid="popup" {...props} />
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
    }

    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderPopup({ ref });
      const popup = screen.getByTestId('popup');
      expect(popup).toBeInstanceOf(window.HTMLDivElement);
      expect(ref).toHaveBeenCalledWith(popup);
    });

    it('applies `class` and `style`, including the state forms', () => {
      renderPopup({
        class: (state) => (state.open ? `is-open-${state.side}` : 'is-closed'),
        style: { color: 'red' },
      });
      const popup = screen.getByTestId('popup');
      expect(popup).toHaveClass('is-open-bottom');
      expect(popup.style.color).toBe('red');
    });

    it('renders the `render` function with its props and state', () => {
      renderPopup({
        render: (props, state) => <section {...props} data-state-open={String(state.open)} />,
      });
      const popup = screen.getByTestId('popup');
      expect(popup.tagName).toBe('SECTION');
      expect(popup).toHaveAttribute('data-state-open', 'true');
    });
  });

  it('throws a descriptive error when rendered outside <PreviewCard.Root>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <PreviewCard.Popup />)).toThrow(
        'PreviewCardRootContext is missing. PreviewCard parts must be placed within <PreviewCard.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws a descriptive error when rendered outside <PreviewCard.Positioner>', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the Root renders its children inside its own owner, so the error reaches the
      // nearest error boundary instead of escaping `render`.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
              <PreviewCard.Root open>
                <PreviewCard.Portal>
                  <PreviewCard.Popup />
                </PreviewCard.Portal>
              </PreviewCard.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'PreviewCardPositionerContext is missing. PreviewCardPositioner parts must be placed within <PreviewCard.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('should render the children', async () => {
    render(() => (
      <PreviewCard.Root open>
        <PreviewCard.Portal>
          <PreviewCard.Positioner>
            <PreviewCard.Popup>Content</PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ));

    expect(screen.getByText('Content')).not.toBe(null);
  });
});
