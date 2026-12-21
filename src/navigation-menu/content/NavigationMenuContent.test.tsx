// Port of packages/react/src/navigation-menu/content/NavigationMenuContent.test.tsx
//
// Solid: rewritten against `test-utils`; `act(fn)` becomes `fn(); flush()`.
// 'server-side rendering' renders NavigationMenuContent.fixtures.tsx on the server. The
// 'post-hydration' cases run as plain client renders, as upstream.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { JSX } from '@solidjs/web';
import { fireEvent, flush, render, renderToString, screen, waitFor } from 'test-utils';
import { SingleItemMenu as ServerSingleItemMenu } from './NavigationMenuContent.fixtures';
import { NavigationMenu } from '..';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
  flush();
}

function SingleItemMenu(props: { content: () => JSX.Element }) {
  return (
    <NavigationMenu.Root>
      <NavigationMenu.List>
        <NavigationMenu.Item>
          <NavigationMenu.Trigger>Item 1</NavigationMenu.Trigger>
          {props.content()}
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

describe('<NavigationMenu.Content />', () => {
  // Solid: upstream skips this suite (`describeConformance.skip`), whose Item has no `value`, so the
  // content never mounts. Giving the Item the Root's `value` mounts it, and the suite runs.
  describeConformance((props) => <NavigationMenu.Content {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <NavigationMenu.Root value="test">
          <NavigationMenu.Item value="test">{node()}</NavigationMenu.Item>
          <NavigationMenu.Portal>
            <NavigationMenu.Positioner>
              <NavigationMenu.Popup>
                <NavigationMenu.Viewport />
              </NavigationMenu.Popup>
            </NavigationMenu.Positioner>
          </NavigationMenu.Portal>
        </NavigationMenu.Root>
      ));
    },
  }));

  describe('server-side rendering', () => {
    it('keeps the content mounted (hidden) in the DOM when keepMounted is true', async () => {
      await renderToString(ServerSingleItemMenu, { keepMounted: true });

      const contents = screen.queryAllByTestId('content-1');
      expect(contents.length).toBe(1);
    });

    it('does not keep the content mounted in the DOM when keepMounted is false', async () => {
      await renderToString(ServerSingleItemMenu, { keepMounted: false });

      const contents = screen.queryAllByTestId('content-1');
      expect(contents.length).toBe(0);
    });
  });

  it('keeps the content mounted (hidden) post-hydration when keepMounted is true', () => {
    render(() => (
      <SingleItemMenu
        content={() => (
          <NavigationMenu.Content keepMounted data-testid="content-1">
            <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
          </NavigationMenu.Content>
        )}
      />
    ));

    const contents = screen.queryAllByTestId('content-1');
    expect(contents.length).toBe(1);
    expect(contents[0]).toHaveAttribute('hidden');
  });

  it('does not keep the content mounted post-hydration when keepMounted is false', () => {
    render(() => (
      <SingleItemMenu
        content={() => (
          <NavigationMenu.Content data-testid="content-1">
            <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
          </NavigationMenu.Content>
        )}
      />
    ));

    expect(screen.queryAllByTestId('content-1').length).toBe(0);
  });

  it('moves content into the popup and keeps it there when switching triggers', async () => {
    render(() => (
      <NavigationMenu.Root>
        <NavigationMenu.List data-testid="list">
          <NavigationMenu.Item value="item-1">
            <NavigationMenu.Trigger>Item 1</NavigationMenu.Trigger>
            <NavigationMenu.Content keepMounted data-testid="content-1">
              <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
            </NavigationMenu.Content>
          </NavigationMenu.Item>
          <NavigationMenu.Item value="item-2">
            <NavigationMenu.Trigger>Item 2</NavigationMenu.Trigger>
            <NavigationMenu.Content keepMounted data-testid="content-2">
              <NavigationMenu.Link href="#link-2">Link 2</NavigationMenu.Link>
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        </NavigationMenu.List>
        <NavigationMenu.Portal>
          <NavigationMenu.Positioner>
            <NavigationMenu.Popup>
              <NavigationMenu.Viewport data-testid="viewport" />
            </NavigationMenu.Popup>
          </NavigationMenu.Positioner>
        </NavigationMenu.Portal>
      </NavigationMenu.Root>
    ));

    const list = screen.getByTestId('list');

    fireEvent.click(screen.getByRole('button', { name: 'Item 1' }));
    await flushMicrotasks();

    const viewport = screen.getByTestId('viewport');
    const content1 = screen.getByTestId('content-1');
    expect(viewport.contains(content1)).toBe(true);
    expect(list.contains(content1)).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Item 2' }));
    await flushMicrotasks();

    await waitFor(() => {
      expect(screen.queryByTestId('content-2')).not.toBe(null);
    });

    const content1After = screen.queryByTestId('content-1');
    const content2 = screen.queryByTestId('content-2');
    if (!content1After || !content2) {
      throw new Error('Expected both contents to remain mounted inside the viewport.');
    }
    expect(viewport.contains(content1After)).toBe(true);
    expect(viewport.contains(content2)).toBe(true);
  });

  it('keeps content mounted inside the popup when closed if the portal is kept mounted', async () => {
    const user = userEvent.setup();
    render(() => (
      <NavigationMenu.Root>
        <NavigationMenu.List>
          <NavigationMenu.Item value="item-1">
            <NavigationMenu.Trigger>Item 1</NavigationMenu.Trigger>
            <NavigationMenu.Content keepMounted data-testid="content-1">
              <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
            </NavigationMenu.Content>
          </NavigationMenu.Item>
        </NavigationMenu.List>
        <NavigationMenu.Portal keepMounted>
          <NavigationMenu.Positioner>
            <NavigationMenu.Popup>
              <NavigationMenu.Viewport data-testid="viewport" />
            </NavigationMenu.Popup>
          </NavigationMenu.Positioner>
        </NavigationMenu.Portal>
      </NavigationMenu.Root>
    ));

    await user.click(screen.getByRole('button', { name: 'Item 1' }));
    await flushMicrotasks();

    const viewport = screen.getByTestId('viewport');
    expect(viewport.contains(screen.getByTestId('content-1'))).toBe(true);

    await user.keyboard('{Escape}');
    await flushMicrotasks();

    await waitFor(() => {
      expect(screen.getByTestId('content-1')).toHaveAttribute('hidden');
    });

    expect(viewport.contains(screen.getByTestId('content-1'))).toBe(true);
  });

  // Content is portaled into the viewport but still bubbles React events up to the List. With a
  // single link, Content's own composite can't move focus, so only the List could take the key.
  it('does not move focus to the next trigger with arrow keys pressed inside the content', async () => {
    const user = userEvent.setup();
    render(() => (
      <NavigationMenu.Root>
        <NavigationMenu.List>
          <NavigationMenu.Item value="item-1">
            <NavigationMenu.Trigger>Item 1</NavigationMenu.Trigger>
            <NavigationMenu.Content>
              <NavigationMenu.Link href="#link-1">Link 1</NavigationMenu.Link>
            </NavigationMenu.Content>
          </NavigationMenu.Item>
          <NavigationMenu.Item value="item-2">
            <NavigationMenu.Trigger>Item 2</NavigationMenu.Trigger>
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
    ));

    await user.click(screen.getByRole('button', { name: 'Item 1' }));
    const link = await screen.findByRole('link', { name: 'Link 1' });
    link.focus();
    flush();
    expect(link).toHaveFocus();

    await user.keyboard('[ArrowRight]');
    await flushMicrotasks();

    expect(link).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Item 2' })).not.toHaveFocus();
  });
});
