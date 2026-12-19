// Port of packages/react/src/select/portal/SelectPortal.test.tsx
// Dropped: `portalConformanceTests` (React conformance suite, not ported to `test/`; the portal
// itself is covered by `utils/popups/portal/FloatingPortal.test.tsx`).
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.Portal />', () => {
  describeConformance((props) => <Select.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Select.Root open>{node()}</Select.Root>);
    },
  }));
});
