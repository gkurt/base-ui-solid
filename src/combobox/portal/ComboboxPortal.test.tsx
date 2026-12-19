// Port of packages/react/src/combobox/portal/ComboboxPortal.test.tsx
// Dropped: `portalConformanceTests` (React conformance suite, not ported to `test/`; the portal
// itself is covered by `utils/popups/portal/FloatingPortal.test.tsx`).
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.Portal />', () => {
  describeConformance((props) => <Combobox.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Combobox.Root open>{node()}</Combobox.Root>);
    },
  }));
});
