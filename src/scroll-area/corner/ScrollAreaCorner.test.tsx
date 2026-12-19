// Port of packages/react/src/scroll-area/corner/ScrollAreaCorner.test.tsx
// The browser-only corner-size case runs against the emulated layout in `../test-layout`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { ScrollArea } from '..';
import { settle, useScrollAreaLayout } from '../test-layout';
import { describeConformance } from '../../../test/describeConformance';

describe('<ScrollArea.Corner />', () => {
  useScrollAreaLayout();

  describeConformance((props) => <ScrollArea.Corner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    // Solid: the viewport metrics come from the emulated layout (`useScrollAreaLayout`) instead of
    // upstream's `mockViewportMetrics` ref, and the corner appears once the layout settles.
    async render(node) {
      const result = render(() => (
        <ScrollArea.Root>
          <ScrollArea.Viewport style={{ width: '100px', height: '100px' }}>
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
      await settle();
      return result;
    },
  }));

  async function renderCorner(cornerProps: Record<string, unknown> = {}) {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport style={{ width: '100px', height: '100px' }}>
          <div style={{ width: '1000px', height: '1000px' }} />
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar orientation="vertical" keepMounted style={{ width: '10px' }} />
        <ScrollArea.Scrollbar orientation="horizontal" keepMounted style={{ height: '10px' }} />
        <ScrollArea.Corner data-testid="corner" {...cornerProps} />
      </ScrollArea.Root>
    ));
    await settle();
  }

  it('is hidden from the accessibility tree by default', async () => {
    await renderCorner();

    expect(screen.getByTestId('corner')).toHaveAttribute('aria-hidden', 'true');
  });

  it('allows overriding aria-hidden', async () => {
    await renderCorner({ 'aria-hidden': undefined });

    expect(screen.getByTestId('corner')).not.toHaveAttribute('aria-hidden');
  });

  describe('interactions', () => {
    it('should apply correct corner size when both scrollbars are present', async () => {
      render(() => (
        <ScrollArea.Root data-testid="root" style={{ width: '200px', height: '200px' }}>
          <ScrollArea.Viewport data-testid="viewport" style={{ width: '100%', height: '100%' }}>
            <div style={{ width: '1000px', height: '1000px' }} />
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" style={{ width: '10px' }} />
          <ScrollArea.Scrollbar orientation="horizontal" style={{ height: '10px' }} />
          <ScrollArea.Corner data-testid="corner" />
        </ScrollArea.Root>
      ));
      await settle();

      // jsdom doesn't inherit custom properties into the computed style, so read the variables
      // from the root that sets them.
      const root = screen.getByTestId('root');
      expect({
        width: root.style.getPropertyValue('--scroll-area-corner-width'),
        height: root.style.getPropertyValue('--scroll-area-corner-height'),
      }).toEqual({ width: '10px', height: '10px' });
      expect(screen.getByTestId('corner').style.width).toBe('10px');
      expect(screen.getByTestId('corner').style.height).toBe('10px');
    });
  });
});
