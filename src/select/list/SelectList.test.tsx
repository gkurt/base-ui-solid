// Port of packages/react/src/select/list/SelectList.test.tsx
//
// Solid: `describeConformance` takes the minimal element as a component and `render` an accessor.
import { describe } from 'vitest';
import { render } from 'test-utils';
import { describeConformance } from '../../../test/describeConformance';
import { Select } from '..';

describe('<Select.List />', () => {
  describeConformance((props) => <Select.List {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>{node()}</Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
    },
  }));
});
