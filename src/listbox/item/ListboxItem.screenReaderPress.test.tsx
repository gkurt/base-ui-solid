// Port of packages/react/src/listbox/item/ListboxItem.screenReaderPress.test.tsx
import { describe, expect, it, vi } from 'vitest';
import { screen } from 'test-utils';
import { pressWithScreenReader } from '../../../test/pointer';
import { isJSDOM } from '../../base-utils/testUtils';
import { platform } from '../../base-utils/platform';
import { ListboxPreview as Listbox } from '..';
import { render } from '../testUtils';

vi.mock('../../base-utils/platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../base-utils/platform')>();
  return { platform: { ...actual.platform, os: { ...actual.platform.os } } };
});

describe.skipIf(isJSDOM)('<Listbox.Item /> screen reader presses', () => {
  it.each([{ os: 'Android' }, { os: 'iOS' }, { os: 'desktop' }])(
    'replaces the opt-in selection on a screen reader press on $os',
    ({ os }) => {
      Object.assign(platform.os, { android: os === 'Android', ios: os === 'iOS' });
      const handleValueChange = vi.fn();
      render(() => (
        <Listbox.Root multiple="opt-in" defaultValue={['a']} onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="a">Apple</Listbox.Item>
            <Listbox.Item value="b">Banana</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
      const [apple, banana] = screen.getAllByRole('option');
      const selected = () => screen.getAllByRole('option', { selected: true });
      expect(selected()).toEqual([apple]);
      pressWithScreenReader(banana);
      expect(selected()).toEqual([banana]);
      pressWithScreenReader(banana);
      expect(selected()).toEqual([banana]);
      expect(handleValueChange.mock.calls.map(([value]) => value)).toEqual([['b']]);
    },
  );
});
