// Port of packages/react/src/navigation-menu/viewport/NavigationMenuViewport.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe } from 'vitest';
import { render } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<NavigationMenu.Viewport />', () => {
  describeConformance((props) => <NavigationMenu.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <NavigationMenu.Root>{node()}</NavigationMenu.Root>);
    },
  }));

});
