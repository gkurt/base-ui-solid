// Port of packages/react/src/avatar/root/AvatarRoot.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Avatar } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Avatar.Root />', () => {
  describeConformance((props) => <Avatar.Root {...props} />, () => ({
    render,
    refInstanceof: window.HTMLSpanElement,
  }));
});
