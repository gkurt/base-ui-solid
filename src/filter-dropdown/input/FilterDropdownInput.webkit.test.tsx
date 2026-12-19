// Port of packages/react/src/filter-dropdown/input/FilterDropdownInput.webkit.test.tsx
//
// Solid: rewritten against `test-utils`. Nothing dropped.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from 'test-utils';
import { Menu } from '../../menu';
import { Select } from '../../select';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';

// Kept in a separate file so the module mock doesn't leak into other tests.
vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );

  return {
    platform: {
      ...actual.platform,
      engine: { ...actual.platform.engine, webkit: true },
    },
  };
});

function SelectTest() {
  return (
    <Select.FilterProvider>
      <Select.Root defaultOpen>
        <Select.Trigger />
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <Select.Input aria-label="Filter" />
              <Select.List>
                <Select.Item value="apple">Apple</Select.Item>
                <Select.Item value="banana">Banana</Select.Item>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </Select.FilterProvider>
  );
}

function MenuTest() {
  return (
    <Menu.FilterProvider>
      <Menu.Root defaultOpen>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Input aria-label="Filter" />
              <Menu.List>
                <Menu.Item>Apple</Menu.Item>
                <Menu.Item>Banana</Menu.Item>
              </Menu.List>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </Menu.FilterProvider>
  );
}

describe('FilterDropdownInput (WebKit)', () => {
  beforeEach(resetBrowserPointer);

  it.each([
    { name: 'Select', Component: SelectTest },
    { name: 'Menu', Component: MenuTest },
  ])(
    '$name: passes focus through the popup when an arrow key returns to the input',
    async ({ Component }) => {
      const user = userEvent.setup();
      render(() => <Component />);
      const input = screen.getByRole('searchbox', { name: 'Filter' });
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
      await user.keyboard('[ArrowDown]');
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant');
      });

      const popup = screen.getByRole('dialog');
      const focused: Element[] = [];
      popup.addEventListener('focusin', (event) => focused.push(event.target as Element));

      // Safari VoiceOver doesn't follow a removed `aria-activedescendant` back to the input.
      await user.keyboard('[ArrowUp]');

      expect(input).not.toHaveAttribute('aria-activedescendant');
      expect(focused).toEqual([popup, input]);
      expect(input).toHaveFocus();
    },
  );
});
