// Port of packages/react/src/slider/track/SliderTrack.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Slider } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Slider.Track />', () => {
  describeConformance((props) => <Slider.Track {...props} />, () => ({
    render: (node) => {
      return render(() => <Slider.Root>{node()}</Slider.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));
});
