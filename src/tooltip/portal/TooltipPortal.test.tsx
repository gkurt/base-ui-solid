// Port of packages/react/src/tooltip/portal/TooltipPortal.test.tsx
//
// Solid: rewritten against `test-utils`. `portalConformanceTests` runs from `test/` with `exhaustive` (its header
// lists what it drops).
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { isInaccessible } from '@testing-library/dom';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Tooltip.Portal />', () => {
  describeConformance((props) => <Tooltip.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Tooltip.Root open>{node()}</Tooltip.Root>);
    },
  }));

  portalConformanceTests({
    render,
    exhaustive: true,
    createComponent: (props) => (
      <Tooltip.Root open>
        <Tooltip.Portal {...props.portal}>
          <Tooltip.Positioner>
            <Tooltip.Popup data-testid="popup">{props.children}</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ),
  });


  describe('prop: keepMounted', () => {
    function ClosedTooltip(props: { keepMounted?: boolean }) {
      return (
        <Tooltip.Root>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal keepMounted={props.keepMounted}>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      );
    }

    it('renders the closed popup as hidden instead of unmounting it', async () => {
      render(() => <ClosedTooltip keepMounted />);

      // jest-dom has no `toBeInaccessible`: check that the closed popup is mounted but hidden.
      expect(isInaccessible(screen.getByTestId('popup'))).toBe(true);
    });

    it('unmounts the closed popup by default', async () => {
      render(() => <ClosedTooltip />);

      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });
});
