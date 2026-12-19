// Port of packages/react/src/combobox/icon/ComboboxIcon.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.Icon />', () => {
  describeConformance((props) => <Combobox.Icon {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => <Combobox.Root open>{node()}</Combobox.Root>);
    },
  }));
});
