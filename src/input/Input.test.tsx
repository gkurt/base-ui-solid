// Port of packages/react/src/input/Input.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Input } from '.';
import { fieldControlConformanceTests } from '../../test/fieldControlConformanceTests';
import { describeConformance } from '../../test/describeConformance';

describe('<Input />', () => {
  describeConformance((props) => <Input {...props} />, () => ({
    refInstanceof: window.HTMLInputElement,
    render,
  }));

  fieldControlConformanceTests({ createComponent: (props) => <Input {...props} /> });
});
