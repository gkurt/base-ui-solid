// Port of packages/react/src/toast/title/ToastTitle.test.tsx
//
// Solid: the 'conformance' block (element, ref, class, style, render function) stays alongside
// `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

const toast = {
  id: 'test',
  title: 'Toast title',
};

describe('<Toast.Title />', () => {
  describeConformance((props) => <Toast.Title {...props}>title</Toast.Title>, () => ({
    refInstanceof: window.HTMLHeadingElement,
    render(node) {
      return render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <Toast.Root toast={toast}>{node()}</Toast.Root>
          </Toast.Viewport>
        </Toast.Provider>
      ));
    },
  }));

  function renderPart(props: Toast.Title.Props) {
    return render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <Toast.Root toast={toast}>
            <Toast.Title data-testid="part" {...props}>
              title
            </Toast.Title>
          </Toast.Root>
        </Toast.Viewport>
      </Toast.Provider>
    ));
  }

  describe('conformance', () => {
    it('renders a <h2> and forwards the ref', () => {
      const ref = vi.fn();
      renderPart({ ref });
      const part = screen.getByTestId('part');
      expect(part).toBeInstanceOf(window.HTMLHeadingElement);
      expect(ref).toHaveBeenCalledWith(part);
    });

    it('applies `class` and `style`', () => {
      renderPart({ class: () => 'from-state', style: { color: 'red' } });
      const part = screen.getByTestId('part');
      expect(part).toHaveClass('from-state');
      expect(part.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderPart({ render: (props) => <div {...props} data-rendered="" /> });
      expect(screen.getByTestId('part')).toHaveAttribute('data-rendered');
      expect(screen.getByTestId('part')).toHaveTextContent('title');
    });
  });
});
