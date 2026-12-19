// Port of packages/react/src/toast/arrow/ToastArrow.test.tsx
//
// Solid: the 'conformance' block (element, ref, class, style, render function) stays alongside
// `describeConformance`.
// Dropped: 'mirrors the resolved side of its positioner' (`skipIf(isJSDOM)`: real layout).
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import { render, screen } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

const toast: Toast.Root.ToastObject = {
  id: 'test',
  title: 'Toast title',
};

describe('<Toast.Arrow />', () => {
  describeConformance((props) => <Toast.Arrow {...props} />, () => ({
    refInstanceof: window.Element,
    render(node) {
      return render(() => (
        <Toast.Provider>
          <Toast.Positioner toast={toast}>{node()}</Toast.Positioner>
        </Toast.Provider>
      ));
    },
  }));

  function renderArrow(props: Toast.Arrow.Props) {
    return render(() => (
      <Toast.Provider>
        <Toast.Positioner toast={toast}>
          <Toast.Arrow data-testid="arrow" {...props} />
        </Toast.Positioner>
      </Toast.Provider>
    ));
  }

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderArrow({ ref });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toBeInstanceOf(window.HTMLDivElement);
      expect(arrow).toHaveAttribute('aria-hidden', 'true');
      expect(ref).toHaveBeenCalledWith(arrow);
    });

    it('applies `class` and `style`', () => {
      renderArrow({ class: () => 'from-state', style: { color: 'red' } });
      const arrow = screen.getByTestId('arrow');
      expect(arrow).toHaveClass('from-state');
      expect(arrow.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderArrow({ render: (props) => <span {...props} /> });
      expect(screen.getByTestId('arrow').tagName).toBe('SPAN');
    });
  });

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <Toast.Positioner>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Toast.Provider>
          <Errored
            fallback={(error) => (
              <span data-testid="error">
                {String(typeof error === 'function' ? error() : error)}
              </span>
            )}
          >
            <Toast.Arrow />
          </Errored>
        </Toast.Provider>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'ToastPositionerContext is missing. ToastPositioner parts must be placed within <Toast.Positioner>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
