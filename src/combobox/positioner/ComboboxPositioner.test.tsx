// Port of packages/react/src/combobox/positioner/ComboboxPositioner.test.tsx
// `positionerConformanceTests` runs from `test/positionerConformanceTests.tsx` in jsdom against
// stubbed layout (see its header; its 'passes the same state object' case is dropped there).
// Dropped:
// - 'keeps the popup on the preferred side when its capped height fits below tall content'
//   (`skipIf(isJSDOM)`): depends on real CSS (`min()`, `var(--available-height)`) and layout.
// Adapted: the scroll-lock case renders through Solid's `render` with a signal forcing a second
// update after mount (upstream renders outside `act()` with `ReactDOMClient`). The `default
// anchor` cases are `skipIf(isJSDOM)` upstream; here they stub the anchors'
// `getBoundingClientRect` (jsdom has no layout), and `React.createRef` becomes a plain variable.
import { describe, expect, it, vi } from 'vitest';
import { onSettled } from 'solid-js';
import { render, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

function stubWidth(element: HTMLElement, width: number) {
  element.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: 20,
      width,
      height: 20,
      toJSON() {},
    }) as DOMRect;
}

describe('<Combobox.Positioner />', () => {
  describeConformance((props) => <Combobox.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Combobox.Root open>
          <Combobox.Portal>{node()}</Combobox.Portal>
        </Combobox.Root>
      ));
    },
  }));

  it('should not lock body scroll when controlled value={[]} triggers a re-render', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    document.body.removeAttribute('style');
    document.documentElement.removeAttribute('style');

    function Test() {
      const [renderCount, forceRender] = signal(0);
      onSettled(() => {
        forceRender(1);
      });
      // A fresh `[]` on each update, like React's re-render passes a new array literal.
      const value = () => {
        renderCount();
        return [];
      };

      return (
        <Combobox.Root multiple value={value()}>
          <Combobox.Input />
          <Combobox.Portal>
            <Combobox.Positioner />
          </Combobox.Portal>
        </Combobox.Root>
      );
    }

    const { unmount } = render(() => <Test />);

    // Wait for mount + the re-render + setTimeout(0) in ScrollLocker.acquire
    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });

    const bodyOverflowX = document.body.style.overflowX;
    const bodyOverflowY = document.body.style.overflowY;
    const htmlOverflowX = document.documentElement.style.overflowX;
    const htmlOverflowY = document.documentElement.style.overflowY;

    unmount();
    document.body.removeAttribute('style');
    document.documentElement.removeAttribute('style');
    consoleSpy.mockRestore();

    expect(bodyOverflowX).not.toBe('hidden');
    expect(bodyOverflowY).not.toBe('hidden');
    expect(htmlOverflowX).not.toBe('hidden');
    expect(htmlOverflowY).not.toBe('hidden');
  });

  describe('default anchor', () => {
    it('uses the input when input group is absent', async () => {
      const inputWidth = 120;
      const triggerWidth = 240;
      let anchorWidth = 0;

      render(() => (
        <Combobox.Root open>
          <Combobox.Input ref={(el: HTMLInputElement) => stubWidth(el, inputWidth)} />
          <Combobox.Trigger ref={(el: HTMLElement) => stubWidth(el, triggerWidth)}>
            Open
          </Combobox.Trigger>
          <Combobox.Portal>
            <Combobox.Positioner
              sideOffset={(data) => {
                anchorWidth = data.anchor.width;
                return 0;
              }}
            >
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="One">One</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      await waitFor(() => {
        expect(anchorWidth).toBeCloseTo(inputWidth, 0);
      });
      expect(anchorWidth).not.toBeCloseTo(triggerWidth, 0);
    });

    it('uses the input group when present', async () => {
      const inputGroupWidth = 240;
      const inputWidth = 120;
      let anchorWidth = 0;

      render(() => (
        <Combobox.Root open>
          <Combobox.InputGroup ref={(el: HTMLElement) => stubWidth(el, inputGroupWidth)}>
            <Combobox.Input ref={(el: HTMLInputElement) => stubWidth(el, inputWidth)} />
            <Combobox.Trigger>Open</Combobox.Trigger>
          </Combobox.InputGroup>
          <Combobox.Portal>
            <Combobox.Positioner
              sideOffset={(data) => {
                anchorWidth = data.anchor.width;
                return 0;
              }}
            >
              <Combobox.Popup>
                <Combobox.List>
                  <Combobox.Item value="One">One</Combobox.Item>
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      await waitFor(() => {
        expect(anchorWidth).toBeCloseTo(inputGroupWidth, 0);
      });
    });
  });

  positionerConformanceTests({
    render,
    stableState: false,
    createComponent: (props) => (
      <Combobox.Root {...props.root}>
        <Combobox.Input {...props.trigger} />
        <Combobox.Portal>
          <Combobox.Positioner {...props.positioner}>
            <Combobox.Popup {...props.popup}>Popup</Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ),
  });
});
