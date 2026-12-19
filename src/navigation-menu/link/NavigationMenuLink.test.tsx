// Port of packages/react/src/navigation-menu/link/NavigationMenuLink.test.tsx
//
// Solid: rewritten against `test-utils`. The direct 'conformance' checks (element, ref, class,
// render function) stay alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen, waitFor } from 'test-utils';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

function MenuWithLink(props: { linkProps?: NavigationMenu.Link.Props }) {
  return (
    <NavigationMenu.Root>
      <NavigationMenu.List>
        <NavigationMenu.Item value="item-1">
          <NavigationMenu.Trigger data-testid="trigger-1">Item 1</NavigationMenu.Trigger>
          <NavigationMenu.Content data-testid="popup-1">
            <NavigationMenu.Link href="#link-1" {...props.linkProps}>
              Link 1
            </NavigationMenu.Link>
          </NavigationMenu.Content>
        </NavigationMenu.Item>
      </NavigationMenu.List>

      <NavigationMenu.Portal>
        <NavigationMenu.Positioner>
          <NavigationMenu.Popup>
            <NavigationMenu.Viewport />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

describe('<NavigationMenu.Link />', () => {
  describeConformance((props) => <NavigationMenu.Link {...props} />, () => ({
    refInstanceof: window.HTMLAnchorElement,
    render(node) {
      return render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>{node()}</NavigationMenu.List>
        </NavigationMenu.Root>
      ));
    },
  }));

  describe('conformance', () => {
    function renderLink(props: NavigationMenu.Link.Props) {
      return render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Link data-testid="link" {...props} />
          </NavigationMenu.List>
        </NavigationMenu.Root>
      ));
    }

    it('renders an anchor and forwards the ref', () => {
      const ref = vi.fn();
      renderLink({ ref, class: 'link', style: { color: 'red' } });
      const link = screen.getByTestId('link');
      expect(link).toBeInstanceOf(window.HTMLAnchorElement);
      expect(link).toHaveClass('link');
      expect(link.style.color).toBe('red');
      expect(ref).toHaveBeenCalledWith(link);
    });

    it('applies the state forms of `class` and the `render` function', () => {
      renderLink({
        active: true,
        class: (state) => (state.active ? 'is-active' : 'is-inactive'),
        render: (props, state) => (
          <span {...(props as any)} data-state-active={String(state.active)} />
        ),
      });
      const link = screen.getByTestId('link');
      expect(link.tagName).toBe('SPAN');
      expect(link).toHaveClass('is-active');
      expect(link).toHaveAttribute('data-state-active', 'true');
    });
  });

  describe('prop: closeOnClick', () => {
    it('closes the menu when clicking a link when true', async () => {
      const user = userEvent.setup();
      render(() => <MenuWithLink linkProps={{ closeOnClick: true }} />);

      const trigger = screen.getByTestId('trigger-1');

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.queryByTestId('popup-1')).not.toBe(null);
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      const link = screen.getByRole('link', { name: 'Link 1' });
      await user.click(link);

      await waitFor(() => expect(screen.queryByTestId('popup-1')).toBe(null));
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('does not close the menu when clicking a link when false', async () => {
      const user = userEvent.setup();
      render(() => <MenuWithLink linkProps={{ closeOnClick: false }} />);

      const trigger = screen.getByTestId('trigger-1');

      await user.click(trigger);

      await waitFor(() => {
        expect(screen.queryByTestId('popup-1')).not.toBe(null);
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');

      const link = screen.getByRole('link', { name: 'Link 1' });
      await user.click(link);

      await waitFor(() => expect(screen.queryByTestId('popup-1')).not.toBe(null));
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });
  });

  describe('prop: active', () => {
    it('when `true`, renders with aria-current="page"', () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item>
              <NavigationMenu.Link href="#" active>
                active
              </NavigationMenu.Link>
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      ));
      expect(screen.getByRole('link', { name: 'active' })).toHaveAttribute('aria-current', 'page');
    });

    it('when `false`, does not render with aria-current="page"', () => {
      render(() => (
        <NavigationMenu.Root>
          <NavigationMenu.List>
            <NavigationMenu.Item>
              <NavigationMenu.Link href="#" active={false}>
                inactive
              </NavigationMenu.Link>
            </NavigationMenu.Item>
          </NavigationMenu.List>
        </NavigationMenu.Root>
      ));
      expect(screen.getByRole('link', { name: 'inactive' })).not.toHaveAttribute('aria-current');
    });
  });

  it('keeps the menu open when a link loses focus without a related target', async () => {
    const user = userEvent.setup();
    render(() => <MenuWithLink />);

    const trigger = screen.getByRole('button', { name: 'Item 1' });
    await user.click(trigger);

    const link = await screen.findByRole('link', { name: 'Link 1' });
    fireEvent.focus(link);
    fireEvent.blur(link, { relatedTarget: null });

    expect(screen.getByRole('link', { name: 'Link 1' })).not.toBe(null);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });
});
