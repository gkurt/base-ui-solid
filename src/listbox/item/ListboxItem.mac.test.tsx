// Port of packages/react/src/listbox/item/ListboxItem.mac.test.tsx
// `act` becomes `flushMicrotasks`.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from 'test-utils';
import { ListboxPreview as Listbox } from '..';
import { flushMicrotasks, render } from '../testUtils';

vi.mock('../../base-utils/platform', async () => {
  const actual = await vi.importActual<typeof import('../../base-utils/platform')>(
    '../../base-utils/platform',
  );
  return { platform: { ...actual.platform, os: { ...actual.platform.os, mac: true } } };
});

/** Upstream `act(async () => element.focus())`. */
async function focus(element: HTMLElement) {
  element.focus();
  await flushMicrotasks();
}

describe('<Listbox.Item /> on macOS', () => {
  it.each([
    {
      name: 'toggles the focused item on Option+Space reported as a space with opt-in selection',
      multiple: 'opt-in' as const,
      key: ' ',
      expected: [['a', 'b']],
    },
    {
      name: 'toggles the focused item on Option+Space reported as a non-breaking space with opt-in selection',
      multiple: 'opt-in' as const,
      key: '\u00a0',
      expected: [['a', 'b']],
    },
    {
      name: 'toggles the focused item on Option+Space with multiple selection',
      multiple: true as const,
      key: '\u00a0',
      expected: [['a', 'b']],
    },
    {
      name: 'does nothing on Option+Space with single selection',
      multiple: false as const,
      key: '\u00a0',
      expected: [],
    },
  ])('$name', async ({ multiple, key, expected }) => {
    const handleValueChange = vi.fn();

    render(() => (
      <Listbox.Root
        multiple={multiple as boolean | 'opt-in'}
        defaultValue={(multiple ? ['a'] : 'a') as any}
        onValueChange={handleValueChange}
      >
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
          <Listbox.Item value="b">b</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const itemB = screen.getByRole('option', { name: 'b' });
    await focus(itemB);

    fireEvent.keyDown(itemB, { key, code: 'Space', altKey: true });
    fireEvent.keyUp(itemB, { key, code: 'Space', altKey: true });
    await flushMicrotasks();

    expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual(expected);
  });

  it('toggles the item with Space after Option+Space pressed it during a typeahead search', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Listbox.Root multiple onValueChange={handleValueChange}>
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
          <Listbox.Item value="b">b</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    await focus(screen.getByRole('option', { name: 'a' }));
    fireEvent.keyDown(screen.getByRole('option', { name: 'a' }), { key: 'b' });
    await flushMicrotasks();
    const itemB = screen.getByRole('option', { name: 'b' });
    expect(itemB).toHaveFocus();

    fireEvent.keyDown(itemB, { key: ' ', code: 'Space', altKey: true });
    fireEvent.keyUp(itemB, { key: ' ', code: 'Space', altKey: true });
    expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['b']]);

    fireEvent.keyDown(itemB, { key: ' ', code: 'Space' });
    fireEvent.keyUp(itemB, { key: ' ', code: 'Space' });

    expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['b'], []]);
  });

  it('toggles the item once while Option+Space is held', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Listbox.Root multiple onValueChange={handleValueChange}>
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const itemA = screen.getByRole('option', { name: 'a' });
    await focus(itemA);

    fireEvent.keyDown(itemA, { key: '\u00a0', code: 'Space', altKey: true });
    const repeatHandled = fireEvent.keyDown(itemA, {
      key: '\u00a0',
      code: 'Space',
      altKey: true,
      repeat: true,
    });

    expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['a']]);
    expect(repeatHandled).toBe(false);
  });

  it.each([
    { name: 'a space', key: ' ' },
    { name: 'a non-breaking space', key: '\u00a0' },
  ])(
    'toggles the focused item on Option+Space reported as $name while a typeahead search is in progress',
    async ({ key }) => {
      const handleValueChange = vi.fn();

      render(() => (
        <Listbox.Root multiple onValueChange={handleValueChange}>
          <Listbox.List>
            <Listbox.Item value="apple">Apple</Listbox.Item>
            <Listbox.Item value="banana">Banana</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      await focus(screen.getByRole('option', { name: 'Apple' }));
      fireEvent.keyDown(screen.getByRole('option', { name: 'Apple' }), { key: 'b' });
      await flushMicrotasks();
      const banana = screen.getByRole('option', { name: 'Banana' });
      expect(banana).toHaveFocus();

      fireEvent.keyDown(banana, { key, code: 'Space', altKey: true });
      fireEvent.keyUp(banana, { key, code: 'Space', altKey: true });
      await flushMicrotasks();

      expect(handleValueChange.mock.calls.map((call) => call[0])).toEqual([['banana']]);
    },
  );

  it('ignores Option+Space on a disabled item, so a range still extends from the earlier press', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Listbox.Root multiple onValueChange={handleValueChange}>
        <Listbox.List>
          <Listbox.Item value="a" disabled>
            a
          </Listbox.Item>
          <Listbox.Item value="b">b</Listbox.Item>
          <Listbox.Item value="c">c</Listbox.Item>
          <Listbox.Item value="d">d</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const option = (name: string) => screen.getByRole('option', { name });
    fireEvent.click(option('c'));
    await focus(option('a'));
    // The non-breaking space Option+Space types on macOS, which `disabledKeys` doesn't block.
    expect(fireEvent.keyDown(option('a'), { key: '\u00a0', code: 'Space', altKey: true })).toBe(
      false,
    );
    fireEvent.keyUp(option('a'), { key: '\u00a0', code: 'Space', altKey: true });
    await flushMicrotasks();
    fireEvent.click(option('d'), { shiftKey: true });

    expect(handleValueChange.mock.lastCall?.[0]).toEqual(['c', 'd']);
  });

  it('moves focus without changing the selection on Option+arrow keys, then toggles with Option+Space', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Listbox.Root
        multiple="opt-in"
        activateOnFocus
        defaultValue={['a']}
        onValueChange={handleValueChange}
      >
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
          <Listbox.Item value="b">b</Listbox.Item>
          <Listbox.Item value="c">c</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const itemA = screen.getByRole('option', { name: 'a' });
    await focus(itemA);

    fireEvent.keyDown(itemA, { key: 'ArrowDown', altKey: true });
    await flushMicrotasks();
    const itemB = screen.getByRole('option', { name: 'b' });
    fireEvent.keyDown(itemB, { key: 'ArrowDown', altKey: true });
    await flushMicrotasks();

    const itemC = screen.getByRole('option', { name: 'c' });
    expect(itemC).toHaveAttribute('data-highlighted');
    expect(handleValueChange).not.toHaveBeenCalled();

    fireEvent.keyDown(itemC, { key: '\u00a0', code: 'Space', altKey: true });
    fireEvent.keyUp(itemC, { key: '\u00a0', code: 'Space', altKey: true });
    await flushMicrotasks();

    expect(handleValueChange).toHaveBeenCalledTimes(1);
    expect(handleValueChange.mock.calls[0][0]).toEqual(['a', 'c']);
  });

  it('does not use Cmd+arrow keys to move without selecting', async () => {
    const handleValueChange = vi.fn();

    render(() => (
      <Listbox.Root multiple="opt-in" defaultValue={['a']} onValueChange={handleValueChange}>
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
          <Listbox.Item value="b">b</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const itemA = screen.getByRole('option', { name: 'a' });
    await focus(itemA);

    fireEvent.keyDown(itemA, { key: 'ArrowDown', metaKey: true });
    await flushMicrotasks();

    expect(itemA).toHaveAttribute('data-highlighted');
    expect(handleValueChange).not.toHaveBeenCalled();
  });
});
