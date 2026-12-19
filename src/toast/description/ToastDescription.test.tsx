// Port of packages/react/src/toast/description/ToastDescription.test.tsx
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

describe('<Toast.Description />', () => {
  describeConformance((props) => <Toast.Description {...props}>description</Toast.Description>, () => ({
    refInstanceof: window.HTMLParagraphElement,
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

  function renderPart(props: Toast.Description.Props) {
    return render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <Toast.Root toast={toast}>
            <Toast.Description data-testid="part" {...props}>
              description
            </Toast.Description>
          </Toast.Root>
        </Toast.Viewport>
      </Toast.Provider>
    ));
  }

  describe('conformance', () => {
    it('renders a <p> and forwards the ref', () => {
      const ref = vi.fn();
      renderPart({ ref });
      const part = screen.getByTestId('part');
      expect(part).toBeInstanceOf(window.HTMLParagraphElement);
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
      expect(screen.getByTestId('part')).toHaveTextContent('description');
    });
  });
});
