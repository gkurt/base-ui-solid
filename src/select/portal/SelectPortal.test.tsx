// Port of packages/react/src/select/portal/SelectPortal.test.tsx
// `portalConformanceTests` runs from `test/` (its header lists what it drops).
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Select.Portal />', () => {
  describeConformance((props) => <Select.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Select.Root open>{node()}</Select.Root>);
    },
  }));

  portalConformanceTests({
    render,
    createComponent: (props) => (
      <Select.Root open>
        <Select.Portal {...props.portal}>
          <Select.Positioner>
            <Select.Popup data-testid="popup">{props.children}</Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ),
  });
});
