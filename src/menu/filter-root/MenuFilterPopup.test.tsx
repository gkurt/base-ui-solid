// Port of packages/react/src/menu/filter-root/MenuFilterPopup.test.tsx
// Solid: rewritten against `test-utils`; `act(...)` becomes `flush()`.
import { describe, expect, it } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { DirectionProvider } from '../../direction-provider';
import { Menu } from '..';

describe('<Menu.Popup /> filter input focus', () => {
  it.each([
    ['vertical', 'ltr', 'ArrowLeft'],
    ['vertical', 'rtl', 'ArrowRight'],
    ['horizontal', 'ltr', 'ArrowUp'],
    ['horizontal', 'rtl', 'ArrowUp'],
  ] as const)('returns focus with the %s %s close key', (orientation, direction, key) => {
    render(() => (
      <DirectionProvider direction={direction}>
        <Menu.FilterProvider>
          <Menu.Root defaultOpen orientation={orientation}>
            <Menu.Trigger>Actions</Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner>
                <Menu.Popup>
                  <Menu.Input aria-label="Filter actions" />
                  <button type="button">Extra action</button>
                  <Menu.List>
                    <Menu.Item>Rename</Menu.Item>
                  </Menu.List>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </Menu.FilterProvider>
      </DirectionProvider>
    ));

    const action = screen.getByRole('button', { name: 'Extra action' });
    action.focus();
    flush();
    expect(action).toHaveFocus();
    fireEvent.keyDown(action, { key });
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });
});
