// Port of packages/react/src/navigation-menu/portal/NavigationMenuPortal.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe } from 'vitest';
import { render } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Portal />', () => {
  describeConformance((props) => <NavigationMenu.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <NavigationMenu.Root value="item">{node()}</NavigationMenu.Root>);
    },
  }));

});
