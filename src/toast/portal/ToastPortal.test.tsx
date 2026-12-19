// Port of packages/react/src/toast/portal/ToastPortal.test.tsx
//
// Solid: the 'conformance' block (element, ref, class, style) stays alongside
// `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Toast.Portal />', () => {
  describeConformance((props) => <Toast.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(node);
    },
  }));

  describe('conformance', () => {
    it('renders a div in the body and forwards the ref', () => {
      const ref = vi.fn();
      render(() => <Toast.Portal data-testid="portal" ref={ref} />);
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal.parentElement).toBe(document.body);
      expect(ref).toHaveBeenCalledWith(portal);
    });

    it('applies `class` and `style`', () => {
      render(() => (
        <Toast.Portal data-testid="portal" class="portal-class" style={{ color: 'red' }} />
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toHaveClass('portal-class');
      expect(portal.style.color).toBe('red');
    });
  });
});
