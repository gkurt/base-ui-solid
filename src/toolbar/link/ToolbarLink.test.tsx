// Port of packages/react/src/toolbar/link/ToolbarLink.test.tsx
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Toolbar } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { NOOP } from '../../internals/noop';
import { ToolbarRootContext } from '../root/ToolbarRootContext';
import { CompositeRootContext } from '../../internals/composite/root/CompositeRootContext';

const testCompositeContext: CompositeRootContext = {
  highlightedIndex: 0,
  onHighlightedIndexChange: NOOP,
  highlightItemOnHover: false,
  relayKeyboardEvent: NOOP,
  syncTabStop: NOOP,
};

const testToolbarContext: ToolbarRootContext = {
  disabled: false,
  orientation: 'horizontal',
};

describe('<Toolbar.Link />', () => {
  describeConformance((props) => <Toolbar.Link {...props} />, () => ({
    refInstanceof: window.HTMLAnchorElement,
    testRenderPropWith: 'a',
    render: (node) => {
      return render(() => (
        <ToolbarRootContext value={testToolbarContext}>
          <CompositeRootContext value={testCompositeContext}>
            {node()}
          </CompositeRootContext>
        </ToolbarRootContext>
      ));
    },
  }));

  describe('ARIA attributes', () => {
    it('renders an anchor', () => {
      render(() => (
        <Toolbar.Root>
          <Toolbar.Link data-testid="link" href="https://base-ui.com" />
        </Toolbar.Root>
      ));

      expect(screen.getByTestId('link')).toBe(screen.getByRole('link'));
    });
  });
});
