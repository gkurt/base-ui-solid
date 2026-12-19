// Port of packages/react/src/scroll-area/content/ScrollAreaContent.test.tsx
// Dropped: the WebKit-only "overflow CSS variables in WebKit" block, which checks cascade results
// of an `@supports` rule that jsdom doesn't evaluate (the rule text itself is still asserted). The
// browser-only resize case runs against the emulated layout in `../test-layout`.
import { describe, expect, it, vi } from 'vitest';
import { Errored, omit } from 'solid-js';
import { render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { ScrollArea } from '..';
import { notifyResize, settle, useScrollAreaLayout } from '../test-layout';
import { describeConformance } from '../../../test/describeConformance';

function getScrollAreaStyles() {
  return Array.from(document.querySelectorAll('style'), (element) => element.textContent).join('');
}

describe('<ScrollArea.Content />', () => {
  describeConformance((props) => <ScrollArea.Content {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <ScrollArea.Root>
          <ScrollArea.Viewport>{node()}</ScrollArea.Viewport>
        </ScrollArea.Root>
      ));
    },
  }));

  useScrollAreaLayout();

  // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
  it('throws a descriptive error when rendered outside <ScrollArea.Viewport>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <ScrollArea.Root>
            <ScrollArea.Content />
          </ScrollArea.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'ScrollAreaViewportContext missing. ScrollAreaViewport parts must be placed within <ScrollArea.Viewport>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('renders the overflow CSS variable reset that WebKit applies to the content', () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport>
          <ScrollArea.Content data-testid="content" />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    ));

    expect(screen.getByTestId('content')).toHaveClass('base-ui-scroll-area-content');
    expect(getScrollAreaStyles()).toContain(
      '@supports (-webkit-backdrop-filter:none){@layer{.base-ui-scroll-area-content{' +
        '--scroll-area-overflow-x-start:initial;--scroll-area-overflow-x-end:initial;' +
        '--scroll-area-overflow-y-start:initial;--scroll-area-overflow-y-end:initial}}}',
    );
  });

  it('recomputes overflow when observed content resizes', async () => {
    const [contentHeight, setContentHeight] = signal(50);

    render(() => (
      <ScrollArea.Root data-testid="root" style={{ width: '100px', height: '100px' }}>
        <ScrollArea.Viewport style={{ width: '100%', height: '100%' }}>
          <ScrollArea.Content data-testid="content" style={{ height: `${contentHeight()}px` }} />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    ));
    await settle();

    const root = screen.getByTestId('root');
    expect(root).not.toHaveAttribute('data-has-overflow-y');

    setContentHeight(1000);
    await settle();
    notifyResize();
    await settle();

    expect(root).toHaveAttribute('data-has-overflow-y');
  });

  it('supports a custom content renderer that does not forward its ref', () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport>
          <ScrollArea.Content
            data-testid="content"
            render={(props) => <div {...omit(props as Record<string, unknown>, 'ref')} />}
          />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    ));

    expect(screen.getByTestId('content')).toBeInTheDocument();
  });
});
