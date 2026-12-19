// Port of packages/react/src/select/positioner/SelectPositioner.test.tsx
// `positionerConformanceTests` runs from `test/positionerConformanceTests.tsx` (see its header).
import { expect, describe, it, beforeEach } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { isJSDOM } from '../../base-utils/testUtils';
import { wait } from '../../../test/wait';
import { Select } from '..';
import { flushMicrotasks, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

// Upstream's forwardRef wrapper around `Select.Trigger`.
function Trigger(props: Select.Trigger.Props) {
  return <Select.Trigger {...props} />;
}

describe('<Select.Positioner />', () => {
  describeConformance((props) => <Select.Positioner {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Portal>{node()}</Select.Portal>
        </Select.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  const triggerStyle = { width: '72px', height: '36px' };
  const popupStyle = { width: '52px', height: '24px' };

  describe.skipIf(isJSDOM)('kept-mounted positioner', () => {
    it('does not retain stale coordinates while closed', async () => {
      render(() => (
        <Select.Root defaultOpen>
          <Trigger style={triggerStyle}>Trigger</Trigger>
          <Select.Portal>
            <Select.Positioner data-testid="positioner" alignItemWithTrigger={false}>
              <Select.Popup style={popupStyle}>Popup</Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      // Upstream's `await render()` is an async `act`; here the first positioning pass lands a
      // macrotask after the mount.
      await wait(0);

      const positioner = screen.getByTestId('positioner');
      expect(positioner.style.transform).not.toBe('');

      await user.keyboard('{Escape}');

      // The portal can remount around the close, so re-query the kept-mounted node.
      await waitFor(() => {
        expect(screen.getByTestId('positioner').hidden).toBe(true);
      });

      // Rendering the full-size popup at coordinates computed for the hidden (zero-size)
      // positioner can overflow the layout viewport on the next open, making mobile Chrome
      // zoom the page out. The positioner must sit at the viewport origin until positioned.
      const closedPositioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(closedPositioner.style.position).toBe('fixed');
      });
      expect(closedPositioner.style.transform).toBe('');
      expect(closedPositioner.style.top).toBe('0px');
      expect(closedPositioner.style.left).toBe('0px');
    });
  });

  positionerConformanceTests({
    render,
    stableState: false,
    createComponent: (props) => (
      <Select.Root {...props.root}>
        <Select.Trigger {...props.trigger}>Trigger</Select.Trigger>
        <Select.Portal>
          <Select.Positioner align="center" alignItemWithTrigger={false} {...props.positioner}>
            <Select.Popup {...props.popup}>Popup</Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ),
  });
});
