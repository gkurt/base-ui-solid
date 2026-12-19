// Port of packages/react/src/combobox/portal/ComboboxPortal.test.tsx
// `portalConformanceTests` runs from `test/` (its header lists what it drops).
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<Combobox.Portal />', () => {
  describeConformance((props) => <Combobox.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Combobox.Root open>{node()}</Combobox.Root>);
    },
  }));

  portalConformanceTests({
    render,
    createComponent: (props) => (
      <Combobox.Root open>
        <Combobox.Portal {...props.portal}>
          <Combobox.Positioner>
            <Combobox.Popup data-testid="popup">{props.children}</Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ),
  });
});
