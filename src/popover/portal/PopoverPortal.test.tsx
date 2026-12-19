// Port of packages/react/src/popover/portal/PopoverPortal.test.tsx
//
// Solid: rewritten against `test-utils`. `portalConformanceTests` runs from `test/` (its header
// lists what it drops).
import { describe } from 'vitest';
import { render } from 'test-utils';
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


});
