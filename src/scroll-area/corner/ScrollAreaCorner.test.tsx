// Port of packages/react/src/scroll-area/corner/ScrollAreaCorner.test.tsx
// Solid: style numbers get explicit `px`. Upstream's async `await render(...)` drains microtasks,
// which is when the viewport measures (`queueMicrotask(computeThumbPosition)`) and the corner
// mounts; `flushMicrotasks()` below does the same after the synchronous `render`.
import { describe, expect, it } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { isJSDOM } from '../../base-utils/testUtils';
import { ScrollArea } from '..';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
    flush();
  }
}

function mockViewportMetrics(viewport: HTMLDivElement | null) {
  if (!viewport) {
    return;
  }

  const metrics = {
    clientHeight: 100,
    scrollHeight: 1000,
    clientWidth: 100,
    scrollWidth: 1000,
  };

  for (const [key, value] of Object.entries(metrics)) {
    const descriptor = Object.getOwnPropertyDescriptor(viewport, key);
    if (!descriptor || descriptor.configurable) {
      Object.defineProperty(viewport, key, { value, configurable: true });
    }
  }
}

describe('<ScrollArea.Corner />', () => {
  describeConformance((props) => <ScrollArea.Corner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    async render(node) {
      const result = render(() => (
        <ScrollArea.Root>
          <ScrollArea.Viewport
            ref={mockViewportMetrics}
            style={{ width: '100px', height: '100px' }}
          >
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" keepMounted style={{ width: '10px' }}>
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          <ScrollArea.Scrollbar orientation="horizontal" keepMounted style={{ height: '10px' }}>
            <ScrollArea.Thumb />
          </ScrollArea.Scrollbar>
          {node()}
        </ScrollArea.Root>
      ));
      await flushMicrotasks();
      return result;
    },
  }));

  it('is hidden from the accessibility tree by default', async () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport ref={mockViewportMetrics} style={{ width: '100px', height: '100px' }}>
          <div style={{ width: '1000px', height: '1000px' }} />
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical" keepMounted style={{ width: '10px' }} />
        <ScrollArea.Scrollbar orientation="horizontal" keepMounted style={{ height: '10px' }} />
        <ScrollArea.Corner data-testid="corner" />
      </ScrollArea.Root>
    ));
    await flushMicrotasks();

    expect(screen.getByTestId('corner')).toHaveAttribute('aria-hidden', 'true');
  });

  it('allows overriding aria-hidden', async () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport ref={mockViewportMetrics} style={{ width: '100px', height: '100px' }}>
          <div style={{ width: '1000px', height: '1000px' }} />
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical" keepMounted style={{ width: '10px' }} />
        <ScrollArea.Scrollbar orientation="horizontal" keepMounted style={{ height: '10px' }} />
        <ScrollArea.Corner data-testid="corner" aria-hidden={undefined} />
      </ScrollArea.Root>
    ));
    await flushMicrotasks();

    expect(screen.getByTestId('corner')).not.toHaveAttribute('aria-hidden');
  });

  describe.skipIf(isJSDOM)('interactions', () => {
    it('should apply correct corner size when both scrollbars are present', async () => {
      render(() => (
        <ScrollArea.Root style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" style={{ width: '10px' }} />
          <ScrollArea.Scrollbar orientation="horizontal" style={{ height: '10px' }} />
          <ScrollArea.Corner data-testid="corner" />
        </ScrollArea.Root>
      ));
      await flushMicrotasks();

      const corner = screen.getByTestId('corner');

      await waitFor(() => {
        const style = getComputedStyle(corner);
        expect({
          width: style.getPropertyValue('--scroll-area-corner-width'),
          height: style.getPropertyValue('--scroll-area-corner-height'),
        }).toEqual({ width: '10px', height: '10px' });
      });
    });
  });
});
