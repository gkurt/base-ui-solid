// Port of packages/react/src/drawer/indent/DrawerIndent.test.tsx
// Solid: `setProps` becomes a signal.
import { describe, expect, it } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Drawer } from '..';

describe('<Drawer.Indent />', () => {
  it('sets data-active when any drawer is open', () => {
    const [open, setOpen] = signal(false);
    render(() => (
      <Drawer.Provider>
        <Drawer.IndentBackground data-testid="bg" />
        <Drawer.Indent data-testid="indent">
          <Drawer.Root open={open()}>
            <Drawer.Trigger>Open</Drawer.Trigger>
          </Drawer.Root>
        </Drawer.Indent>
      </Drawer.Provider>
    ));

    expect(screen.getByTestId('indent')).toHaveAttribute('data-inactive', '');
    expect(screen.getByTestId('indent')).not.toHaveAttribute('data-active');

    setOpen(true);
    flush();

    expect(screen.getByTestId('indent')).toHaveAttribute('data-active', '');
    expect(screen.getByTestId('indent')).not.toHaveAttribute('data-inactive');
    expect(screen.getByTestId('bg')).toHaveAttribute('data-active', '');
  });
});
