// Port of packages/react/src/combobox/input/ComboboxInput.gecko.test.tsx
import { expect, vi, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Combobox } from '..';
import { DirectionProvider } from '../../direction-provider';
import { setupUser } from '../testUtils';

vi.mock('../../base-utils/platform', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/platform')>('../../base-utils/platform');
  return {
    ...actual,
    platform: {
      ...actual.platform,
      engine: { ...actual.platform.engine, gecko: true },
    },
  };
});

describe('<Combobox.Input /> in Gecko RTL', () => {
  it('uses Gecko RTL caret positions for Home and End', async () => {
    const user = setupUser();
    render(() => (
      <DirectionProvider direction="rtl">
        <Combobox.Root defaultInputValue="apple">
          <Combobox.Input />
        </Combobox.Root>
      </DirectionProvider>
    ));

    const input = screen.getByRole<HTMLInputElement>('combobox');
    input.focus();

    await user.keyboard('{Home}');
    expect(input.selectionStart).toBe(input.value.length);

    await user.keyboard('{End}');
    expect(input.selectionStart).toBe(0);
  });
});
