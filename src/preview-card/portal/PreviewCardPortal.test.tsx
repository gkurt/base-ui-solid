// Port of packages/react/src/preview-card/portal/PreviewCardPortal.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class) stays
// alongside `describeConformance`; `portalConformanceTests` runs from `test/` (its header
// lists what it drops).
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<PreviewCard.Portal />', () => {
  describeConformance((props) => <PreviewCard.Portal keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <PreviewCard.Root open>{node()}</PreviewCard.Root>);
    },
  }));

  portalConformanceTests({
    render,
    createComponent: (props) => (
      <PreviewCard.Root open>
        <PreviewCard.Portal {...props.portal}>
          <PreviewCard.Positioner>
            <PreviewCard.Popup data-testid="popup">{props.children}</PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ),
  });

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal keepMounted data-testid="portal" ref={ref} class="portal" />
        </PreviewCard.Root>
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal).toHaveClass('portal');
      expect(ref).toHaveBeenCalledWith(portal);
    });
  });

});
