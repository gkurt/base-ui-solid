// Port of packages/react/src/navigation-menu/popup/NavigationMenuPopup.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes a props signal (`renderSized`), `<style
// dangerouslySetInnerHTML>` is `<style innerHTML>`, `{cond && <X />}` is `<Show>`, `act(fn)` is
// `fn(); flush()` and numeric style values get `px`. The inline callback-ref cases keep their
// names: Solid calls a ref once and never re-runs it, so the detach/re-attach on each React
// render they guard against cannot happen here, and they check the same outcome.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, omit, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

const sizeTransitionStyles = `
  .test-navigation-menu-popup {
    transition: width 100ms, height 100ms;
    width: var(--popup-width);
    height: var(--popup-height);
  }
  .test-navigation-menu-positioner {
    width: var(--positioner-width);
    height: var(--positioner-height);
  }
  .test-navigation-menu-viewport {
    overflow: hidden;
    width: 100%;
    height: 100%;
  }
`;

type TestSizedNavigationMenuProps = NavigationMenu.Root.Props & {
  keepMountedPortal?: boolean;
  keepMountedContent?: boolean;
  narrowExtra?: boolean;
  wideExtra?: boolean;
  inlinePopupRef?: boolean;
  inlineContentRef?: boolean;
  positionerSized?: boolean;
};

function TestSizedNavigationMenu(props: TestSizedNavigationMenuProps) {
  const rootProps = omit(
    props,
    'keepMountedPortal',
    'keepMountedContent',
    'narrowExtra',
    'wideExtra',
    'inlinePopupRef',
    'inlineContentRef',
    'positionerSized',
  );

  return (
    <NavigationMenu.Root {...rootProps}>
      <style innerHTML={sizeTransitionStyles} />
      <NavigationMenu.List style={{ display: 'flex' }}>
        <NavigationMenu.Item value="wide">
          <NavigationMenu.Trigger>Wide</NavigationMenu.Trigger>
          <NavigationMenu.Content
            keepMounted={props.keepMountedContent ?? false}
            ref={props.inlineContentRef ? (node: HTMLElement) => void node : undefined}
          >
            <div style={{ width: '700px', height: '400px' }}>Wide panel</div>
            <Show when={props.wideExtra}>
              <div data-testid="wide-extra" style={{ width: '700px', height: '50px' }} />
            </Show>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
        <NavigationMenu.Item value="narrow">
          <NavigationMenu.Trigger>Narrow</NavigationMenu.Trigger>
          <NavigationMenu.Content keepMounted={props.keepMountedContent ?? false}>
            <div style={{ width: '300px', height: '200px' }}>Narrow panel</div>
            <Show when={props.narrowExtra}>
              <div data-testid="narrow-extra" style={{ width: '300px', height: '50px' }} />
            </Show>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
      </NavigationMenu.List>
      <NavigationMenu.Portal keepMounted={props.keepMountedPortal ?? false}>
        <NavigationMenu.Positioner
          data-testid="positioner"
          class={props.positionerSized ? 'test-navigation-menu-positioner' : undefined}
        >
          <NavigationMenu.Popup
            data-testid="popup"
            class="test-navigation-menu-popup"
            ref={props.inlinePopupRef ? (node: HTMLElement) => void node : undefined}
          >
            <NavigationMenu.Viewport
              class={props.positionerSized ? 'test-navigation-menu-viewport' : undefined}
            />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

function TestAnchorSizedNavigationMenu(
  props: NavigationMenu.Root.Props & { contentWidth: number | string },
) {
  const rootProps = omit(props, 'contentWidth');
  const contentWidth = () =>
    typeof props.contentWidth === 'number' ? `${props.contentWidth}px` : props.contentWidth;

  return (
    <NavigationMenu.Root {...rootProps}>
      <style innerHTML={sizeTransitionStyles} />
      <NavigationMenu.List>
        <NavigationMenu.Item value="item">
          <NavigationMenu.Trigger style={{ width: '300px' }}>Item</NavigationMenu.Trigger>
          <NavigationMenu.Content style={{ width: 'max-content' }}>
            <div style={{ width: contentWidth(), height: '40px' }}>Panel</div>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
      </NavigationMenu.List>
      <NavigationMenu.Portal>
        <NavigationMenu.Positioner data-testid="positioner" class="test-navigation-menu-positioner">
          <NavigationMenu.Popup
            data-testid="popup"
            class="test-navigation-menu-popup"
            style={{ position: 'relative', 'box-sizing': 'border-box', border: '1px solid' }}
          >
            <NavigationMenu.Viewport data-testid="viewport" class="test-navigation-menu-viewport" />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

function renderSized(initialProps: TestSizedNavigationMenuProps) {
  const [props, setProps] = createSignal<TestSizedNavigationMenuProps>(initialProps);
  const result = render(() => <TestSizedNavigationMenu {...props()} />);

  return {
    ...result,
    async setProps(nextProps: Partial<TestSizedNavigationMenuProps>) {
      setProps((previous) => ({ ...previous, ...nextProps }));
      flush();
      await Promise.resolve();
      flush();
    },
  };
}

function spyOnPopupWidthWrites(popup: HTMLElement, sizeProperty = '--popup-width') {
  const setPropertySpy = vi.spyOn(popup.style, 'setProperty');

  return () =>
    setPropertySpy.mock.calls
      .filter(([property]) => property === sizeProperty)
      .map(([, value]) => value);
}

function TestDeferredControlledNavigationMenu() {
  const [value, setValue] = createSignal<string | null>('wide');

  return (
    <TestSizedNavigationMenu
      value={value()}
      onValueChange={(nextValue) => {
        setTimeout(() => setValue(nextValue));
      }}
    />
  );
}

async function waitForAnimationFrames() {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
  flush();
}

async function waitForAutoPopupSize(popup: HTMLElement) {
  await waitFor(() => {
    expect(popup.style.getPropertyValue('--popup-width')).toBe('auto');
  });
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
      const positioner = screen.getByTestId('positioner');

      await waitFor(() => {
        expect(popup.style.getPropertyValue('--popup-width')).toBe('auto');
      });
      expect(popup.offsetWidth).toBe(700);
      expect(positioner.style.getPropertyValue('--positioner-width')).toBe('700px');

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await user.hover(screen.getByRole('button', { name: 'Narrow' }));

      await waitFor(() => {
        expect(screen.getByText('Narrow panel')).toBeVisible();
      });
      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });

      expect(getPopupWidthWrites()[0]).toBe('700px');
      expect(positioner.style.getPropertyValue('--positioner-width')).toBe('300px');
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

    it('transitions from the previous panel size when the popup has an inline ref', async () => {
      const { setProps } = renderSized({ value: 'wide', inlinePopupRef: true });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);
      expect(popup.offsetWidth).toBe(700);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ value: 'narrow' });

      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });

      const popupWidthWrites = getPopupWidthWrites();
      expect(popupWidthWrites[0]).toBe('700px');
      const narrowWidthIndex = popupWidthWrites.indexOf('300px');
      expect(narrowWidthIndex).toBeGreaterThan(0);
      expect(narrowWidthIndex).toBeLessThan(popupWidthWrites.indexOf('auto'));
    });

    it.each([
      { name: 'mounted', keepMountedContent: false },
      { name: 'kept-mounted', keepMountedContent: true },
    ])(
      'sizes the positioner once when switching to $name content',
      async ({ keepMountedContent }) => {
        const { setProps } = renderSized({ value: 'wide', keepMountedContent });

        const popup = await screen.findByTestId('popup');
        const positioner = screen.getByTestId('positioner');
        await waitForAutoPopupSize(popup);

        const getPositionerWidthWrites = spyOnPopupWidthWrites(positioner, '--positioner-width');

        await setProps({ value: 'narrow' });
        await waitForAutoPopupSize(popup);

        expect(getPositionerWidthWrites()).toEqual(['300px']);
      },
    );

    it('transitions back when switching to content that is still leaving', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const { setProps } = renderSized({ value: 'wide' });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);

      // Keeps the wide content mounted in its exit transition.
      const wideContent = screen.getByText('Wide panel').parentElement!;
      const exitAnimation = wideContent.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 5000,
      });

      await setProps({ value: 'narrow' });
      await waitFor(() => {
        expect(popup.offsetWidth).toBe(300);
      });
      expect(wideContent).toHaveAttribute('data-ending-style');

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ value: 'wide' });

      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('700px');
      });
      expect(getPopupWidthWrites()[0]).toBe('300px');

      exitAnimation.finish();
      flush();
    });

    it('does not resize the popup when content with an inline ref re-renders', async () => {
      const { setProps } = renderSized({ value: 'wide', inlineContentRef: true });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ delay: 100 });
      await waitForAnimationFrames();

      expect(getPopupWidthWrites()).toEqual([]);
    });

    it('transitions from the grown panel size when the content grew without a DOM change', async () => {
      const { setProps } = renderSized({ value: 'wide' });

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);
      expect(positioner.style.getPropertyValue('--positioner-height')).toBe('400px');

      // Inline styles aren't observed as content changes, like an image that loads.
      screen.getByText('Wide panel').style.height = '450px';
      await waitForAnimationFrames();
      expect(popup.offsetHeight).toBe(450);
      expect(positioner.style.getPropertyValue('--positioner-height')).toBe('400px');

      const getPopupHeightWrites = spyOnPopupWidthWrites(popup, '--popup-height');

      await setProps({ value: 'narrow' });

      expect(getPopupHeightWrites()[0]).toBe('450px');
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

    it('transitions from the previous panel size when the app applies the requested value later', async () => {
      render(() => <TestDeferredControlledNavigationMenu />);

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);
      expect(popup.offsetWidth).toBe(700);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      fireEvent.click(screen.getByRole('button', { name: 'Narrow' }));
      flush();

      await waitFor(() => {
        expect(screen.getByText('Narrow panel')).toBeVisible();
      });
      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('300px');
      });

      // The narrow panel's size is applied right after the wide panel's size it animates from.
      const popupWidthWrites = getPopupWidthWrites();
      const narrowWidthIndex = popupWidthWrites.indexOf('300px');
      expect(narrowWidthIndex).toBeGreaterThan(0);
      expect(popupWidthWrites[narrowWidthIndex - 1]).toBe('700px');
    });

    it('starts a switch during a running size transition from the in-flight size', async () => {
      // A controlled value keeps a resting pointer from switching items by hover first.
      const { setProps } = renderSized({ value: 'narrow' });

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);

      // Fixed sizes between the two panel sizes stand in for a running transition.
      popup.style.setProperty('--popup-width', '500px');
      popup.style.setProperty('--popup-height', '300px');
      positioner.style.setProperty('--positioner-width', '700px');
      positioner.style.setProperty('--positioner-height', '400px');
      expect(popup.offsetWidth).toBe(500);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ value: 'wide' });

      expect(getPopupWidthWrites()[0]).toBe('500px');
    });

    it('keeps the frozen size when the window resizes during the exit transition', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const { setProps } = renderSized({ value: 'wide', keepMountedPortal: true });

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);

      // Keeps the popup mounted in its exit transition.
      const exitAnimation = popup.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 5000 });

      await setProps({ value: null });

      expect(popup).toHaveAttribute('data-ending-style');
      expect(popup.style.getPropertyValue('--popup-width')).toBe('700px');

      fireEvent(window, new Event('resize'));
      await waitForAnimationFrames();

      expect(popup).toHaveAttribute('data-ending-style');
      expect(popup.style.getPropertyValue('--popup-width')).toBe('700px');
      expect(positioner.style.getPropertyValue('--positioner-width')).toBe('700px');

      exitAnimation.finish();
      flush();
    });

    it('does not restart a switch transition when the inactive kept-mounted content changes', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const { setProps } = renderSized({ value: 'wide', keepMountedContent: true });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);

      // Keeps the switch transition running until the test finishes it.
      const sizeAnimation = popup.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 5000 });
      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ value: 'narrow' });
      await waitForAnimationFrames();
      const switchWidthWrites = getPopupWidthWrites();
      expect(switchWidthWrites).toEqual(['700px', '300px']);

      await setProps({ value: 'narrow', wideExtra: true });
      const wideExtra = screen.getByTestId('wide-extra');
      expect(wideExtra).not.toBe(null);
      await waitForAnimationFrames();

      sizeAnimation.finish();
      await waitForAutoPopupSize(popup);

      const popupWidthWrites = getPopupWidthWrites();
      expect(popupWidthWrites).toEqual(['700px', '300px', 'auto']);
    });

    it('resizes a running switch transition when the active content changes', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const { setProps } = renderSized({ value: 'wide', keepMountedContent: true });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);

      // Keeps the switch transition running until the test finishes it.
      const sizeAnimation = popup.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 5000 });
      const getPopupHeightWrites = spyOnPopupWidthWrites(popup, '--popup-height');

      await setProps({ value: 'narrow' });
      await waitForAnimationFrames();
      const switchHeightWrites = getPopupHeightWrites();
      expect(switchHeightWrites).toEqual(['400px', '200px']);

      await setProps({ value: 'narrow', narrowExtra: true });

      await waitFor(() => {
        const popupHeightWrites = getPopupHeightWrites();
        expect(popupHeightWrites).toContain('250px');
      });
      sizeAnimation.finish();
    });

    it('does not resize the popup when inactive kept-mounted content changes', async () => {
      const { setProps } = renderSized({ value: 'wide', keepMountedContent: true });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);
      expect(screen.getByText('Narrow panel')).not.toBeVisible();

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ narrowExtra: true });
      await waitForAnimationFrames();

      expect(screen.getByTestId('narrow-extra')).not.toBe(null);
      expect(getPopupWidthWrites()).toEqual([]);
    });

    it('resizes the positioner when the active content changes in place', async () => {
      const { setProps } = renderSized({ value: 'narrow' });

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);
      expect(positioner.style.getPropertyValue('--positioner-height')).toBe('200px');

      await setProps({ narrowExtra: true });

      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-height')).toBe('250px');
      });
    });

    it('widens a positioner sized by its width variable when the active content grows wider', async () => {
      render(() => <TestSizedNavigationMenu value="narrow" positionerSized />);

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);
      expect(positioner.style.getPropertyValue('--positioner-width')).toBe('300px');
      expect(popup.offsetWidth).toBe(300);

      const widerPanel = document.createElement('div');
      widerPanel.style.width = '500px';
      widerPanel.style.height = '200px';
      screen.getByText('Narrow panel').replaceWith(widerPanel);

      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-width')).toBe('500px');
      });
      await waitForAutoPopupSize(popup);
      expect(popup.offsetWidth).toBe(500);
    });

    it('resizes when content that was inactive and is active again changes in place', async () => {
      const { setProps } = renderSized({ value: 'wide', keepMountedContent: true });

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);

      await setProps({ value: 'narrow', keepMountedContent: true });
      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-height')).toBe('200px');
      });
      await setProps({ value: 'wide', keepMountedContent: true });
      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-height')).toBe('400px');
      });

      await setProps({ value: 'wide', keepMountedContent: true, wideExtra: true });

      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-height')).toBe('450px');
      });
    });

    it('sizes the positioner once when the kept-mounted content it switches to changes in the same render', async () => {
      const { setProps } = renderSized({ value: 'wide', keepMountedContent: true });

      const popup = await screen.findByTestId('popup');
      const positioner = screen.getByTestId('positioner');
      await waitForAutoPopupSize(popup);

      const getPositionerWidthWrites = spyOnPopupWidthWrites(positioner, '--positioner-width');

      await setProps({ value: 'narrow', keepMountedContent: true, narrowExtra: true });

      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-height')).toBe('250px');
      });
      await waitForAutoPopupSize(popup);
      await waitForAnimationFrames();
      await waitForAnimationFrames();

      expect(getPositionerWidthWrites()).toEqual(['300px']);
    });

    it('expands to content sized by the anchor width when opened by click', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      render(() => <TestAnchorSizedNavigationMenu contentWidth="var(--anchor-width, 100px)" />);

      await user.click(screen.getByRole('button', { name: 'Item' }));

      const positioner = await screen.findByTestId('positioner');
      const viewport = screen.getByTestId('viewport');

      // The content and the popup's borders.
      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-width')).toBe('302px');
      });
      await waitForAutoPopupSize(screen.getByTestId('popup'));
      expect(viewport.clientWidth).toBe(300);
      expect(viewport.scrollWidth).toBe(300);
    });

    it('includes the borders in the first fixed width of an initially open popup', async () => {
      const setPropertySpy = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
      render(() => <TestAnchorSizedNavigationMenu defaultValue="item" contentWidth={300} />);

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);

      const fixedPopupWidthWrites = setPropertySpy.mock.calls
        .filter(
          ([property, value], index) =>
            property === '--popup-width' &&
            value !== 'auto' &&
            setPropertySpy.mock.contexts[index] === popup.style,
        )
        .map(([, value]) => value);
      // Resetting mocks after each test keeps a prototype spy installed, and later spies on
      // `style.setProperty` would reuse it.
      setPropertySpy.mockRestore();
      expect(fixedPopupWidthWrites[0]).toBe('302px');
    });

    it('sizes the positioner when rendered open by default', async () => {
      render(() => <TestSizedNavigationMenu defaultValue="wide" />);

      const positioner = await screen.findByTestId('positioner');

      await waitFor(() => {
        expect(positioner.style.getPropertyValue('--positioner-width')).toBe('700px');
      });
    });

    it('transitions once when switching to kept-mounted content', async () => {
      const { setProps } = renderSized({ value: 'wide', keepMountedContent: true });

      const popup = await screen.findByTestId('popup');
      await waitForAutoPopupSize(popup);

      const getPopupWidthWrites = spyOnPopupWidthWrites(popup);

      await setProps({ value: 'narrow' });

      await waitFor(() => {
        expect(getPopupWidthWrites()).toContain('auto');
      });
      await waitForAnimationFrames();

      const popupWidthWrites = getPopupWidthWrites();
      expect(popupWidthWrites[0]).toBe('700px');
      expect(popupWidthWrites.filter((width) => width === '300px')).toHaveLength(1);
      expect(popupWidthWrites.indexOf('300px')).toBeLessThan(popupWidthWrites.indexOf('auto'));
    });
  });
});
