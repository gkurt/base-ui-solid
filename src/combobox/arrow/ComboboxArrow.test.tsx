// Port of packages/react/src/combobox/arrow/ComboboxArrow.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.Arrow />', () => {
  describeConformance((props) => <Combobox.Arrow {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Combobox.Root defaultOpen>
          <Combobox.Portal>
            <Combobox.Positioner>{node()}</Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));
    },
  }));
});
