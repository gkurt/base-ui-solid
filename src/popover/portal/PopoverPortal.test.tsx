// Port of packages/react/src/popover/portal/PopoverPortal.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class) stays
// alongside `describeConformance`; `portalConformanceTests` runs from `test/` (its header lists what
// it drops). 'prop: keepMounted' is Solid-only coverage.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Popover.Portal />', () => {
  describeConformance((props) => <Popover.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Popover.Root open>{node()}</Popover.Root>);
    },
  }));

  portalConformanceTests({
    render,
    createComponent: (props) => (
      <Popover.Root open>
        <Popover.Portal {...props.portal}>
          <Popover.Positioner>
            <Popover.Popup data-testid="popup">{props.children}</Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    ),
  });

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <Popover.Root open>
          <Popover.Portal data-testid="portal" ref={ref} class="portal" />
        </Popover.Root>
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal).toHaveClass('portal');
      expect(ref).toHaveBeenCalledWith(portal);
    });
  });

  describe('prop: keepMounted', () => {
    function KeepMounted(props: { keepMounted?: boolean }) {
      return (
        <Popover.Root>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal keepMounted={props.keepMounted}>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup">Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    it('renders the closed popup as hidden instead of unmounting it', () => {
      render(() => <KeepMounted keepMounted />);
      expect(screen.getByTestId('popup')).not.toBeVisible();
    });

    it('unmounts the closed popup by default', () => {
      render(() => <KeepMounted />);
      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });
});
