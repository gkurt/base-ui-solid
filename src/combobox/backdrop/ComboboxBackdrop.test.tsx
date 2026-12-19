// Port of packages/react/src/combobox/backdrop/ComboboxBackdrop.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.Backdrop />', () => {
  describeConformance((props) => <Combobox.Backdrop {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Combobox.Root defaultOpen>
          <Combobox.Portal>{node()}</Combobox.Portal>
        </Combobox.Root>
      ));
    },
  }));
});
