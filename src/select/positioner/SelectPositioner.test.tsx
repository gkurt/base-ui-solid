// Port of packages/react/src/select/positioner/SelectPositioner.test.tsx
// `positionerConformanceTests` runs from `test/positionerConformanceTests.tsx` in jsdom against
// stubbed layout (see its header; its 'passes the same state object' case is dropped there).
// The `kept-mounted positioner` describe is
// `skipIf(isJSDOM)` upstream; it is kept here because jsdom still runs Floating UI's transform
// positioning (with zeroed geometry), which is all it asserts on.
// Solid-only tests (marked) cover the `alignItemWithTrigger` side states.
import { expect, describe, it, beforeEach } from 'vitest';
import { flush, render, screen, waitFor } from 'test-utils';
import { Select } from '..';
import { flushMicrotasks, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { positionerConformanceTests } from '../../../test/positionerConformanceTests';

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

  describe('kept-mounted positioner', () => {
    it('does not retain stale coordinates while closed', async () => {
      const user = setupUser();
      render(() => (
        <Select.Root defaultOpen>
          <Select.Trigger style={triggerStyle}>Trigger</Select.Trigger>
          <Select.Portal>
            <Select.Positioner data-testid="positioner" alignItemWithTrigger={false}>
              <Select.Popup style={popupStyle}>Popup</Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner.style.transform).not.toBe('');
      });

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

  describe('prop: alignItemWithTrigger', () => {
    // Solid-only test
    it('positions against the trigger with a real side when disabled', async () => {
      render(() => (
        <Select.Root open>
          <Select.Trigger>Trigger</Select.Trigger>
          <Select.Portal>
            <Select.Positioner data-testid="positioner" alignItemWithTrigger={false}>
              <Select.Popup data-testid="popup">Popup</Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      await flushMicrotasks();

      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner).toHaveAttribute('data-side', 'bottom');
      });
      expect(screen.getByTestId('popup')).toHaveAttribute('data-side', 'bottom');
    });

    // Solid-only test
    it('falls back to a real side when the trigger sits at the viewport edge', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">Trigger</Select.Trigger>
          <Select.Portal>
            <Select.Positioner data-testid="positioner">
              <Select.Popup>Popup</Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      const user = setupUser();
      await user.click(screen.getByTestId('trigger'));

      // jsdom reports the trigger at the viewport's top edge (within the 20px collision
      // threshold), so the aligned mode falls back to regular positioning.
      const positioner = screen.getByTestId('positioner');
      await waitFor(() => {
        expect(positioner).not.toHaveAttribute('data-side', 'none');
      });
      expect(positioner).toHaveAttribute('data-side', 'bottom');
    });

    // Solid-only test
    it('does not align with the trigger when opened by touch', async () => {
      render(() => (
        <Select.Root>
          <Select.Trigger data-testid="trigger">Trigger</Select.Trigger>
          <Select.Portal>
            <Select.Positioner data-testid="positioner">
              <Select.Popup>Popup</Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      // Solid-only: dispatched by hand because user-event's touch `click` has an empty
      // `pointerType` (browsers report `touch`), which would overwrite the recorded open method.
      const trigger = screen.getByTestId('trigger');
      const touchEvent = (type: string) =>
        new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', detail: 1 });
      trigger.dispatchEvent(touchEvent('pointerdown'));
      trigger.dispatchEvent(touchEvent('pointerup'));
      trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 }));
      trigger.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, detail: 1 }));
      trigger.dispatchEvent(touchEvent('click'));
      flush();

      await screen.findByRole('listbox');
      const positioner = screen.getByTestId('positioner');
      // Touch never enters the aligned mode, so `none` is never rendered.
      expect(positioner).not.toHaveAttribute('data-side', 'none');
      await waitFor(() => {
        expect(positioner).toHaveAttribute('data-side', 'bottom');
      });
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
