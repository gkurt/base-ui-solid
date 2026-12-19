// Port of packages/react/src/drawer/indent-background/DrawerIndentBackground.test.tsx
// Solid: `setProps` becomes a signal.
import { describe, expect, it } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Drawer } from '..';

describe('<Drawer.IndentBackground />', () => {
  it('sets data-active when any drawer is open', () => {
    const [open, setOpen] = signal(false);
    render(() => (
      <Drawer.Provider>
        <Drawer.IndentBackground data-testid="bg" />
        <Drawer.Root open={open()}>
          <Drawer.Trigger>Open</Drawer.Trigger>
        </Drawer.Root>
      </Drawer.Provider>
    ));

    const background = screen.getByTestId('bg');

    expect(background.getAttribute('data-inactive')).toBe('');
    expect(background.getAttribute('data-active')).toBeNull();

    setOpen(true);
    flush();

    expect(background.getAttribute('data-active')).toBe('');
    expect(background.getAttribute('data-inactive')).toBeNull();
  });
});
