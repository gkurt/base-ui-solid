// Port of packages/react/src/select/arrow/SelectArrow.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.Arrow />', () => {
  describeConformance((props) => <Select.Arrow {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Positioner alignItemWithTrigger={false}>{node()}</Select.Positioner>
        </Select.Root>
      ));
    },
  }));
});
