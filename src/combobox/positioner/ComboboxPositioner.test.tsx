// Port of packages/react/src/combobox/positioner/ComboboxPositioner.test.tsx
// Adapted: the scroll-lock case renders through Solid's `render` with a signal forcing a second
// update after mount (upstream renders outside `act()` with `ReactDOMClient`), and
// `React.createRef` becomes a `{ current }` object.
import { describe, expect, it, vi } from 'vitest';
import { onSettled } from 'solid-js';
import { render, screen, waitFor } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Combobox } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';
import { isJSDOM } from '../../base-utils/testUtils';

describe('<Combobox.Positioner />', () => {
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

  // https://github.com/mui/base-ui/issues/5118
  it.skipIf(isJSDOM)(
    'keeps the popup on the preferred side when its capped height fits below tall content',
    async () => {
      const items = Array.from({ length: 40 }, (_, index) => `item-${index}`);

      render(() => (
        // Anchor fixed near the bottom of the viewport: less room below than above,
        // but still more than the List's capped height.
        <div style={{ position: 'fixed', bottom: '120px', left: '100px' }}>
          <Combobox.Root open items={items}>
            <Combobox.Input />
            <Combobox.Portal>
              <Combobox.Positioner data-testid="positioner" side="bottom" sideOffset={0}>
                <Combobox.Popup>
                  <Combobox.List
                    style={{ 'max-height': 'min(80px, var(--available-height))', 'overflow-y': 'auto' }}
                  >
                    {(item: string) => (
                      <Combobox.Item value={item} style={{ height: '30px' }}>
                        {item}
                      </Combobox.Item>
                    )}
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        </div>
      ));

      // The 40-item list (~1200px) overflows the room below the anchor, but the List is
      // capped to 80px which fits. The `--available-height` var must be seeded before
      // `size()` runs, otherwise `min(80px, var(--available-height))` is invalid on the
      // first `flip()` pass, the list is measured at full height, and the popup flips up.
      await waitFor(() => {
        expect(screen.getByTestId('positioner')).toHaveAttribute('data-side', 'bottom');
      });
    },
  );

  describe.skipIf(isJSDOM)('default anchor', () => {
    it('uses the input when input group is absent', async () => {
      const inputWidth = 120;
      const triggerWidth = 240;
      let anchorWidth = 0;
      const inputRef: { current: HTMLInputElement | null } = { current: null };

      render(() => (
        <Combobox.Root open>
          <Combobox.Input
            ref={(el: HTMLInputElement) => {
              inputRef.current = el;
            }}
            style={{ width: `${inputWidth}px` }}
          />
          <Combobox.Trigger style={{ width: `${triggerWidth}px` }}>Open</Combobox.Trigger>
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
        expect(anchorWidth).toBeCloseTo(inputRef.current!.getBoundingClientRect().width, 0);
      });
      expect(anchorWidth).not.toBeCloseTo(triggerWidth, 0);
    });

    it('uses the input group when present', async () => {
      const inputGroupWidth = 240;
      const inputWidth = 120;
      let anchorWidth = 0;

      render(() => (
        <Combobox.Root open>
          <Combobox.InputGroup style={{ width: `${inputGroupWidth}px` }}>
            <Combobox.Input style={{ width: `${inputWidth}px` }} />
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
});
