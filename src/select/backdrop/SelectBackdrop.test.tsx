// Port of packages/react/src/select/backdrop/SelectBackdrop.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.Backdrop />', () => {
  describeConformance((props) => <Select.Backdrop {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Select.Root open>{node()}</Select.Root>);
    },
  }));
});
