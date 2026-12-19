// Port of packages/react/src/navigation-menu/item/NavigationMenuItem.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe } from 'vitest';
import { render } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Item />', () => {
  describeConformance((props) => <NavigationMenu.Item {...props} />, () => ({
    refInstanceof: window.HTMLLIElement,
    render(node) {
      return render(() => <NavigationMenu.Root>{node()}</NavigationMenu.Root>);
    },
  }));

});
