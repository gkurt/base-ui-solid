// Port of packages/react/src/menu/arrow/MenuArrow.test.tsx
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.Arrow />', () => {
  describeConformance((props) => <Menu.Arrow {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>{node()}</Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
  }));
});
