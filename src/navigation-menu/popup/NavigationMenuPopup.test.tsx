// Port of packages/react/src/navigation-menu/popup/NavigationMenuPopup.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes a signal. The direct 'conformance'
// checks (element, ref, class, render function) stay alongside `describeConformance`.
// The 'size transitions' block is `skipIf(isJSDOM)` upstream (it needs layout). It runs here with
// stubs: the popup's `offsetWidth`/`offsetHeight` follow its open content (700x400 for 'wide',
// 300x200 for 'narrow'), and `ResizeObserver` reports the popup's size when it starts observing.
// `toBeVisible()` checks become presence/`hidden` checks: jsdom has no layout, and the positioner
// stays transparent until Floating UI settles.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { flush, render, screen, waitFor } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

function TestSizedNavigationMenu(
  props: NavigationMenu.Root.Props & { keepMountedPortal?: boolean },
) {
  return (
    <NavigationMenu.Root {...props}>
      <NavigationMenu.List style={{ display: 'flex' }}>
        <NavigationMenu.Item value="wide">
          <NavigationMenu.Trigger>Wide</NavigationMenu.Trigger>
          <NavigationMenu.Content>
            <div style={{ width: '700px', height: '400px' }}>Wide panel</div>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item value="narrow">
          <NavigationMenu.Trigger>Narrow</NavigationMenu.Trigger>
          <NavigationMenu.Content>
            <div style={{ width: '300px', height: '200px' }}>Narrow panel</div>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
      </NavigationMenu.List>
      <NavigationMenu.Portal keepMounted={props.keepMountedPortal ?? false}>
        <NavigationMenu.Positioner data-testid="positioner">
          <NavigationMenu.Popup data-testid="popup" class="test-navigation-menu-popup">
            <NavigationMenu.Viewport />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

function spyOnPopupWidthWrites(popup: HTMLElement) {
  const setPropertySpy = vi.spyOn(popup.style, 'setProperty');

  return () =>
    setPropertySpy.mock.calls
      .filter(([property]) => property === '--popup-width')
      .map(([, value]) => value);
}

/**
 * Solid: see the file header. The size of the popup is the size of its open content.
 */
function stubPopupLayout() {
  function getSize(element: HTMLElement) {
    if (element.getAttribute('data-testid') !== 'popup') {
      return { width: 0, height: 0 };
    }
    const text = element.querySelector('[data-open]')?.textContent ?? '';
    if (text.includes('Wide panel')) {
      return { width: 700, height: 400 };
    }
    if (text.includes('Narrow panel')) {
      return { width: 300, height: 200 };
    }
    return { width: 0, height: 0 };
  }

  const widthSpy = vi
    .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
    .mockImplementation(function getWidth(this: HTMLElement) {
      return getSize(this).width;
    });
  const heightSpy = vi
    .spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    .mockImplementation(function getHeight(this: HTMLElement) {
      return getSize(this).height;
    });

  const originalResizeObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(private callback: ResizeObserverCallback) {}

    observe() {
      this.callback([], this as unknown as ResizeObserver);
    }

    unobserve() {}

    disconnect() {}
  } as unknown as typeof ResizeObserver;

  return () => {
    widthSpy.mockRestore();
    heightSpy.mockRestore();
    globalThis.ResizeObserver = originalResizeObserver;
  };
}

describe('<NavigationMenu.Popup />', () => {
  describeConformance((props) => <NavigationMenu.Popup {...props} />, () => ({
    refInstanceof: window.HTMLElement,
    render(node) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>{node()}</NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderPopup(props: NavigationMenu.Popup.Props) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup data-testid="popup" {...props} />
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    }

    it('renders a nav and forwards the ref', () => {
      const ref = vi.fn();
      renderPopup({ ref, class: 'popup', style: { color: 'red' } });
      const popup = screen.getByTestId('popup');
      expect(popup.tagName).toBe('NAV');
      expect(popup).toHaveClass('popup');
      expect(popup.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(popup);
    });

    it('applies the state forms of `class` and the `render` function', () => {
      renderPopup({
        class: (state) => (state.open ? `is-open-${state.side}` : 'is-closed'),
        render: (props, state) => (
          <section {...(props as any)} data-state-open={String(state.open)} />
        ),
      });
      const popup = screen.getByTestId('popup');
      expect(popup.tagName).toBe('SECTION');
      expect(popup).toHaveClass('is-open-bottom');
      expect(popup).toHaveAttribute('data-state-open', 'true');
    });
  });

  describe('size transitions', () => {
    let restoreLayout: () => void;

    beforeEach(() => {
      restoreLayout = stubPopupLayout();
    });

    afterEach(() => {
      restoreLayout();
    });

    it('transitions from the previous panel size when switching items by hover', async () => {
      // The safe-polygon lock sets `pointer-events: none` on the list while hovering.
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(() => <TestSizedNavigationMenu />);

      await user.hover(screen.getByRole('button', { name: 'Wide' }));

      const popup = await screen.findByTestId('popup');

      await waitFor(() => {
        expect(popup.style.getPropertyValue('--popup-width')).toBe('auto');
      });
      expect(popup.offsetWidth).toBe(700);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await user.hover(screen.getByRole('button', { name: 'Narrow' }));

      await waitFor(() => {
        expect(screen.getByText('Narrow panel')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });

      expect(getPopupWidthWrites()[0]).toBe('700px');
    });

    it('transitions from the previous panel size when the controlled value switches', async () => {
      const [value, setValue] = createSignal<string | null>('wide');
      render(() => <TestSizedNavigationMenu value={value()} />);

      const popup = await screen.findByTestId('popup');

      await waitFor(() => {
        expect(popup.style.getPropertyValue('--popup-width')).toBe('auto');
      });
      expect(popup.offsetWidth).toBe(700);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      setValue('narrow');
      flush();

      await waitFor(() => {
        expect(screen.getByText('Narrow panel')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });

      expect(getPopupWidthWrites()[0]).toBe('700px');
    });

    it('does not start from the closed panel size when reopening a kept-mounted popup', async () => {
      const [value, setValue] = createSignal<string | null>('wide');
      render(() => <TestSizedNavigationMenu value={value()} keepMountedPortal />);

      const popup = await screen.findByTestId('popup');

      await waitFor(() => {
        expect(popup.style.getPropertyValue('--popup-width')).toBe('auto');
      });
      expect(popup.offsetWidth).toBe(700);

      setValue(null);
      flush();

      await waitFor(() => {
        expect(screen.getByTestId('positioner')).toHaveAttribute('hidden');
      });

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      setValue('narrow');
      flush();

      await waitFor(() => {
        expect(screen.getByText('Narrow panel')).toBeInTheDocument();
      });
      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });

      expect(getPopupWidthWrites()).not.toContain('700px');
    });
  });
});
