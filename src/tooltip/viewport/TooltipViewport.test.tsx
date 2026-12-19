// Port of packages/react/src/tooltip/viewport/TooltipViewport.test.tsx
//
// Solid: rewritten against `test-utils`. `viewportConformanceTests` (`openOn: 'focus'`) runs from
// `test/viewportConformanceTests.tsx` (see its header for its own drops).
import { describe, expect, it } from 'vitest';
import { For, omit } from 'solid-js';
import { flush, isJSDOM, render, screen, waitFor } from 'test-utils';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { viewportConformanceTests } from '../../../test/viewportConformanceTests';

describe('<Tooltip.Viewport />', () => {
  describeConformance((props) => <Tooltip.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Tooltip.Root open>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>{node()}</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
    },
  }));

  viewportConformanceTests({
    render,
    openOn: 'focus',
    createComponent: (props) => (
      <Tooltip.Root {...props.root}>
        {(state: { payload: unknown }) => (
          <>
            <For each={props.triggers}>
              {(trigger) => <Tooltip.Trigger delay={0} {...omit(trigger, 'key')} />}
            </For>
            <Tooltip.Portal {...props.portal}>
              <Tooltip.Positioner {...props.positioner}>
                <Tooltip.Popup {...props.popup}>
                  <Tooltip.Viewport {...props.viewport}>
                    {props.renderContent(state.payload)}
                  </Tooltip.Viewport>
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </>
        )}
      </Tooltip.Root>
    ),
  });

  it.skipIf(isJSDOM)('anchors the positioner from the far edge while it transitions', async () => {
    render(() => (
      <Tooltip.Root>
        <style>{`[data-testid="positioner"] { transition: transform 100ms; }`}</style>
        {/* Leave room on the left so the popup does not flip. */}
        <Tooltip.Trigger
          delay={0}
          closeDelay={0}
          style={{ position: 'fixed', top: '200px', left: '300px' }}
        >
          Trigger
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner side="left" data-testid="positioner">
            <Tooltip.Popup>
              <Tooltip.Viewport>Content</Tooltip.Viewport>
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });

    trigger.focus();
    flush();

    const positioner = await screen.findByTestId('positioner');

    await waitFor(() => {
      expect(positioner).toHaveAttribute('data-side', 'left');
    });

    // A transitioning popup on the left side is positioned from the right edge so a size change
    // keeps its far edge in place.
    await waitFor(() => {
      expect(positioner.style.right).not.toBe('');
    });
    expect(positioner.style.left).toBe('');
  });

  it.skipIf(isJSDOM)('should mirror the instant animation type of the tooltip', async () => {
    render(() => (
      <Tooltip.Root>
        <Tooltip.Trigger delay={0} closeDelay={0}>
          Trigger
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner>
            <Tooltip.Popup>
              <Tooltip.Viewport data-testid="viewport">Content</Tooltip.Viewport>
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });

    trigger.focus();
    flush();

    await waitFor(() => {
      expect(screen.getByTestId('viewport')).toHaveAttribute('data-instant', 'focus');
    });
  });
});
