// Port of packages/react/src/meter/track/MeterTrack.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Meter } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Meter.Track />', () => {
  describeConformance((props) => <Meter.Track {...props} />, () => ({
    render: (node) => {
      return render(() => <Meter.Root value={30}>{node()}</Meter.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));
});
