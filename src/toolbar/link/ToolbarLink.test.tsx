// Port of packages/react/src/toolbar/link/ToolbarLink.test.tsx
// and packages/react/src/toolbar/link/ToolbarLink.spec.tsx (type check of the render callback props).
// A small ref/class/render check stays alongside `describeConformance`.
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

  it('renders an anchor with the ref, class and render function', () => {
    let ref: HTMLElement | undefined;
    render(() => (
      <Toolbar.Root>
        <Toolbar.Link
          ref={(el) => (ref = el)}
          class="link"
          href="https://base-ui.com"
          render={(props) => {
            // `Toolbar.Link` exposes the native `<a>` props in its `render` callback.
            const href: string | undefined = (props as { href?: string }).href;
            return <a {...props} data-href={href} />;
          }}
        />
      </Toolbar.Root>
    ));
    const link = screen.getByRole('link');
    expect(link).toHaveClass('link');
    expect(link).toHaveAttribute('data-href', 'https://base-ui.com');
    expect(ref).toBe(link);
  });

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
