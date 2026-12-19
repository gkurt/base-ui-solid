// Port of packages/react/src/select/icon/SelectIcon.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.Icon />', () => {
  describeConformance((props) => <Select.Icon {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => <Select.Root open>{node()}</Select.Root>);
    },
  }));
});
