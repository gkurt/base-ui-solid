// Port of packages/react/src/navigation-menu/popup/NavigationMenuPopup.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes a signal, `<style
// dangerouslySetInnerHTML>` is `<style innerHTML>` and numeric style values get `px`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, omit } from 'solid-js';
import { flush, render, screen, waitFor } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

const sizeTransitionStyles = `
  .test-navigation-menu-popup {
    transition: width 100ms, height 100ms;
    width: var(--popup-width);
    height: var(--popup-height);
  }
`;

function TestSizedNavigationMenu(
  props: NavigationMenu.Root.Props & { keepMountedPortal?: boolean },
) {
  const rootProps = omit(props, 'keepMountedPortal');

  return (
    <NavigationMenu.Root {...rootProps}>
      <style innerHTML={sizeTransitionStyles} />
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

  describe.skipIf(isJSDOM)('size transitions', () => {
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
        expect(screen.getByText('Narrow panel')).toBeVisible();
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
        expect(screen.getByText('Narrow panel')).toBeVisible();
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
        expect(screen.getByTestId('positioner')).not.toBeVisible();
      });

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      setValue('narrow');
      flush();

      await waitFor(() => {
        expect(screen.getByText('Narrow panel')).toBeVisible();
      });
      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });

      expect(getPopupWidthWrites()).not.toContain('700px');
    });
  });
});
