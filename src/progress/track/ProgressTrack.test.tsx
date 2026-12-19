// Port of packages/react/src/progress/track/ProgressTrack.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Progress } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Progress.Track />', () => {
  describeConformance((props) => <Progress.Track {...props} />, () => ({
    render: (node) => {
      return render(() => <Progress.Root value={40}>{node()}</Progress.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));
});
