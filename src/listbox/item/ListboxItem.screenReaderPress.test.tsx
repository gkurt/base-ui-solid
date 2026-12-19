// Port of packages/react/src/listbox/item/ListboxItem.screenReaderPress.test.tsx
// Upstream runs this only in a browser (`describe.skipIf(isJSDOM)`); its press is plain
// `fireEvent` calls, so it runs in jsdom here. `pressWithScreenReader` is upstream's
// `packages/react/test/pointer.ts` helper, inlined.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from 'test-utils';
import { platform } from '../../base-utils/platform';
import { ListboxPreview as Listbox } from '..';
import { render } from '../testUtils';

vi.mock('../../base-utils/platform', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../base-utils/platform')>();
  return { platform: { ...actual.platform, os: { ...actual.platform.os } } };
});

function pressWithScreenReader(element: Element) {
  const pointerInit = { pointerType: 'mouse', width: 1, height: 1, pressure: 0 };
  fireEvent.pointerDown(element, { ...pointerInit, detail: 0, buttons: 0 });
  fireEvent.mouseDown(element, { detail: 0 });
  fireEvent.pointerUp(element, pointerInit);
  fireEvent.mouseUp(element, { detail: 0 });
  fireEvent.click(element, { detail: 0 });
}

describe('<Listbox.Item /> screen reader presses', () => {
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
