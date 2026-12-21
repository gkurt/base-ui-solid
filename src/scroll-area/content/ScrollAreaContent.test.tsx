// Port of packages/react/src/scroll-area/content/ScrollAreaContent.test.tsx
// Solid: `rerender` becomes a signal; style numbers get explicit `px`; the missing-context error is
// caught by an `Errored` boundary instead of rejecting the render call; a React component that
// drops its ref becomes a render function that omits it.
// 'keeps a mask fade with var() fallbacks in nested viewports before hydration' renders
// ScrollAreaContent.fixtures.tsx on the server and never hydrates it.
// Dropped:
// - 'keeps the reset when the rendered element changes': it re-renders with a new `render` element.
//   A Solid `render` is read once when the part mounts, so there is no element change to follow.
import { describe, expect, it, vi } from 'vitest';
import { Errored, omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { fireEvent, render, renderToString, screen, waitFor } from 'test-utils';
import { NestedMaskedAreas } from './ScrollAreaContent.fixtures';
import { signal } from '../../base-utils/signal';
import { isJSDOM } from '../../base-utils/testUtils';
import { platform } from '../../base-utils/platform';
import { ScrollArea } from '..';
import { describeConformance } from '../../../test/describeConformance';

const OVERFLOW_Y_START = '--scroll-area-overflow-y-start';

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

  // The reset sits behind a WebKit-only `@supports` query, so its effect is only
  // observable in a real WebKit browser.
  describe.skipIf(!platform.engine.webkit)('overflow CSS variables in WebKit', () => {
    function renderArea(contentProps: () => ScrollArea.Content.Props = () => ({})) {
      return (
        <ScrollArea.Root style={{ width: '100px', height: '100px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div data-testid="sibling" />
            <ScrollArea.Content {...contentProps()}>
              <div data-testid="descendant" style={{ height: '1000px' }} />
            </ScrollArea.Content>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      );
    }

    async function scrollTo(scrollTop: number) {
      const viewport = screen.getByTestId('viewport');

      fireEvent.scroll(viewport, { target: { scrollTop } });

      await waitFor(() => {
        expect(viewport.style.getPropertyValue(OVERFLOW_Y_START)).toBe(`${scrollTop}px`);
      });
    }

    function getOverflowYStart(testId: string) {
      return getComputedStyle(screen.getByTestId(testId)).getPropertyValue(OVERFLOW_Y_START);
    }

    it('keeps the viewport overflow CSS variables out of the content subtree', async () => {
      render(() => renderArea());
      await scrollTo(50);

      // The variables still inherit outside the content element.
      expect(getOverflowYStart('sibling')).toBe('50px');
      expect(getOverflowYStart('descendant')).toBe('');
    });

    it('keeps a mask fade with var() fallbacks in nested viewports before hydration', async () => {
      // Server-rendered markup that is not hydrated: no viewport has written its variables.
      await renderToString(NestedMaskedAreas);

      const endFadeOnly =
        'linear-gradient(rgba(0, 0, 0, 0) 0px, rgb(0, 0, 0) 0px, ' +
        'rgb(0, 0, 0) calc(100% - 40px), rgba(0, 0, 0, 0) 100%)';

      expect(getComputedStyle(screen.getByTestId('outer')).maskImage).toBe(endFadeOnly);
      expect(getComputedStyle(screen.getByTestId('inner')).maskImage).toBe(endFadeOnly);
    });

    it('lets a stylesheet opt the content back in', async () => {
      render(() => (
        <>
          <style>{`.opt-in{${OVERFLOW_Y_START}:inherit}`}</style>
          {renderArea(() => ({ class: 'opt-in' }))}
        </>
      ));
      await scrollTo(50);

      expect(getOverflowYStart('descendant')).toBe('50px');
    });

    it('follows an inline opt-in as it is added and removed', async () => {
      const [contentProps, setContentProps] = signal<ScrollArea.Content.Props>({});
      render(() => renderArea(contentProps));
      await scrollTo(50);

      expect(getOverflowYStart('descendant')).toBe('');

      setContentProps({ style: { [OVERFLOW_Y_START]: 'inherit' } as JSX.CSSProperties });
      await waitFor(() => {
        expect(getOverflowYStart('descendant')).toBe('50px');
      });

      setContentProps({});
      await scrollTo(75);

      expect(getOverflowYStart('sibling')).toBe('75px');
      expect(getOverflowYStart('descendant')).toBe('');
    });
  });

  it.skipIf(isJSDOM)('recomputes overflow when observed content resizes', async () => {
    const [contentHeight, setContentHeight] = signal(50);

    render(() => (
      <ScrollArea.Root data-testid="root" style={{ width: '100px', height: '100px' }}>
        <ScrollArea.Viewport style={{ width: '100%', height: '100%' }}>
          <ScrollArea.Content data-testid="content" style={{ height: `${contentHeight()}px` }} />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    ));
    const root = screen.getByTestId('root');

    await waitFor(() => expect(root).not.toHaveAttribute('data-has-overflow-y'));

    setContentHeight(1000);

    await waitFor(() => expect(root).toHaveAttribute('data-has-overflow-y'));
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
