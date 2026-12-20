// Port of packages/react/src/listbox/list/ListboxList.test.tsx
// `act` becomes `flushMicrotasks`; `setProps` re-renders through a props signal; React `key` lists
// become `<For>`; `ReactDOM.createPortal` becomes `<Portal mount>`; a React element in `render`
// becomes a render function that merges its handler with `mergeProps`. React's `onBlur` listens to
// `focusout`, so 'focus left the list' dispatches `focusout`.
// Solid runs refs before the element is connected, so the mount-time focus in the list ref waits
// for a microtask.
import { expect, vi, describe, it } from 'vitest';
import { createSignal, For, Show } from 'solid-js';
import { Portal, type JSX } from '@solidjs/web';
import { fireEvent, flush, screen } from 'test-utils';
import { useListboxRootContext } from '../root/ListboxRootContext';
import { mergeProps } from '../../merge-props';
import { ListboxPreview as Listbox } from '..';
import { flushMicrotasks, render } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

/** Upstream `act(async () => element.focus())`. */
async function focus(element: HTMLElement) {
  element.focus();
  await flushMicrotasks();
}

describe('<Listbox.List />', () => {
  describeConformance((props) => <Listbox.List {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Listbox.Root>{node()}</Listbox.Root>);
    },
  }));

  describe('ARIA attributes', () => {
    it.each([
      { name: 'multiple selection', multiple: true, expected: 'true' },
      { name: 'opt-in selection', multiple: 'opt-in' as const, expected: 'true' },
      { name: 'single selection', multiple: false, expected: null },
    ])('sets aria-multiselectable to $expected with $name', ({ multiple, expected }) => {
      render(() => (
        <Listbox.Root multiple={multiple}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByRole('listbox').getAttribute('aria-multiselectable')).toBe(expected);
    });

    it.each([
      { name: 'enabled', disabled: false, expected: null },
      { name: 'disabled', disabled: true, expected: 'true' },
    ])('sets aria-disabled to $expected when the listbox is $name', ({ disabled, expected }) => {
      render(() => (
        <Listbox.Root disabled={disabled}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByRole('listbox').getAttribute('aria-disabled')).toBe(expected);
    });

    it.each([
      { name: 'vertical by default', orientation: undefined, expected: 'vertical' },
      { name: 'horizontal', orientation: 'horizontal' as const, expected: 'horizontal' },
    ])('sets aria-orientation to $name', ({ orientation, expected }) => {
      render(() => (
        <Listbox.Root orientation={orientation}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByRole('listbox')).toHaveAttribute('aria-orientation', expected);
    });
  });

  describe('key presses from content inside the list', () => {
    function renderList(input: () => JSX.Element) {
      return render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Item value="apple">Apple</Listbox.Item>
            <Listbox.Item value="banana">Banana</Listbox.Item>
            {input()}
          </Listbox.List>
        </Listbox.Root>
      ));
    }

    it('moves focus to the matching item when typing in an input inside the list', async () => {
      const { user } = renderList(() => <input aria-label="Rename" />);
      await focus(screen.getByRole('textbox', { name: 'Rename' }));

      await user.keyboard('b');

      expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();
    });

    it('leaves typing in a portaled input to the input', async () => {
      const { user } = renderList(() => (
        <Portal mount={document.body}>
          <input aria-label="Rename" />
        </Portal>
      ));
      const textbox = screen.getByRole('textbox', { name: 'Rename' });
      await focus(textbox);

      await user.keyboard('b');

      expect(textbox).toHaveFocus();
      expect(textbox).toHaveValue('b');
    });
  });

  describe('focus on the list element', () => {
    // JSDOM has no `scrollIntoView`, so the item gets one to record the calls.
    function spyOnScrollIntoView(element: HTMLElement) {
      const scrollIntoView = vi.fn();
      element.scrollIntoView = scrollIntoView;
      return scrollIntoView;
    }

    function renderList(rootProps: Listbox.Root.Props<string> = {}) {
      return render(() => (
        <Listbox.Root {...rootProps}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
            <Listbox.Item value="c">c</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
    }

    it.each([
      { name: 'the selected item', rootProps: { defaultValue: 'c' }, expected: 'c' },
      { name: 'the first item when nothing is selected', rootProps: {}, expected: 'a' },
    ])(
      'passes focus to $name and scrolls to it when focus comes from elsewhere',
      async ({ rootProps, expected }) => {
        renderList(rootProps);
        const list = screen.getByRole('listbox');
        const item = screen.getByRole('option', { name: expected });
        const scrollSpy = spyOnScrollIntoView(item);

        await focus(list);

        expect(item).toHaveFocus();
        expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
      },
    );

    it.each([
      { name: 'the pointer was released', end: (list: HTMLElement) => fireEvent.pointerUp(list) },
      {
        name: 'the press was canceled',
        end: (list: HTMLElement) => fireEvent.pointerCancel(list),
      },
      {
        name: 'a key was pressed',
        end: () => fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Shift' }),
      },
      { name: 'focus left the list', end: (list: HTMLElement) => fireEvent.focusOut(list) },
    ])(
      'scrolls to the tab stop when the list receives focus after a press and $name',
      async ({ end }) => {
        renderList({ defaultValue: 'a' });
        const list = screen.getByRole('listbox');
        const itemA = screen.getByRole('option', { name: 'a' });
        await focus(itemA);
        const scrollSpy = spyOnScrollIntoView(itemA);

        fireEvent.pointerDown(list);
        end(list);
        await focus(list);

        expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
      },
    );

    it.skipIf(isJSDOM)('passes focus to the tab stop without scrolling after a press', async () => {
      const names = Array.from({ length: 40 }, (_, index) => `item ${index}`);
      render(() => (
        <Listbox.Root defaultValue="item 0">
          <Listbox.List style={{ height: '100px', overflow: 'auto' }}>
            <For each={names}>
              {(name) => (
                <Listbox.Item value={name} style={{ height: '20px' }}>
                  {name}
                </Listbox.Item>
              )}
            </For>
          </Listbox.List>
        </Listbox.Root>
      ));

      const list = screen.getByRole('listbox');
      list.scrollTop = 400;
      expect(list.scrollTop).toBe(400);

      // A press on a gap between items or on a group label focuses the list.
      fireEvent.pointerDown(list);
      await focus(list);

      expect(screen.getByRole('option', { name: 'item 0' })).toHaveFocus();
      expect(list.scrollTop).toBe(400);
    });

    it.each([
      { name: 'the first item', rootProps: {}, expected: 'a' },
      { name: 'the selected item', rootProps: { defaultValue: 'c' }, expected: 'c' },
    ])(
      'moves focus to $name when focused during mount before items register',
      async ({ rootProps, expected }) => {
        render(() => (
          <Listbox.Root {...rootProps}>
            <Listbox.List
              ref={(node: HTMLElement) => {
                // Solid: refs run before the element is connected, so the focus waits until it is.
                queueMicrotask(() => node?.focus());
              }}
            >
              <Listbox.Item value="a">a</Listbox.Item>
              <Listbox.Item value="b">b</Listbox.Item>
              <Listbox.Item value="c">c</Listbox.Item>
            </Listbox.List>
          </Listbox.Root>
        ));
        await flushMicrotasks();

        const item = screen.getByRole('option', { name: expected });
        expect(item).toHaveFocus();
        expect(item).toHaveAttribute('data-highlighted');
      },
    );

    it('moves focus to the tab stop when items mount into a focused empty list', async () => {
      function App(props: { names: string[] }) {
        return (
          <Listbox.Root defaultValue="b">
            <Listbox.List>
              <For each={props.names}>
                {(name) => <Listbox.Item value={name}>{name}</Listbox.Item>}
              </For>
            </Listbox.List>
          </Listbox.Root>
        );
      }

      const { setProps } = render(App, { names: [] as string[] });
      const list = screen.getByRole('listbox');
      await focus(list);
      expect(list).toHaveFocus();

      await setProps({ names: ['a', 'b'] });

      const itemB = screen.getByRole('option', { name: 'b' });
      expect(itemB).toHaveFocus();
      expect(itemB).toHaveAttribute('data-highlighted');
    });

    it('does not steal focus when items mount after focus left an empty list', async () => {
      function App(props: { names: string[] }) {
        return (
          <>
            <button type="button">Outside</button>
            <Listbox.Root>
              <Listbox.List>
                <For each={props.names}>
                  {(name) => <Listbox.Item value={name}>{name}</Listbox.Item>}
                </For>
              </Listbox.List>
            </Listbox.Root>
          </>
        );
      }

      const { setProps } = render(App, { names: [] as string[] });
      const list = screen.getByRole('listbox');
      const outside = screen.getByRole('button', { name: 'Outside' });
      await focus(list);
      expect(list).toHaveFocus();
      await focus(outside);
      expect(outside).toHaveFocus();

      await setProps({ names: ['a', 'b'] });

      expect(outside).toHaveFocus();
      expect(screen.getByRole('option', { name: 'a' })).not.toHaveAttribute('data-highlighted');
    });
  });

  describe('a custom onKeyDown handler', () => {
    it.each([
      { name: 'onKeyDown prop', key: ' ', useRender: false },
      { name: 'onKeyDown prop', key: 'Enter', useRender: false },
      { name: 'render prop onKeyDown', key: ' ', useRender: true },
      { name: 'render prop onKeyDown', key: 'Enter', useRender: true },
    ])('activates the focused item on $key when the list has $name', async ({ key, useRender }) => {
      const handleKeyDown = vi.fn();
      const { user } = render(() => (
        <Listbox.Root multiple="opt-in">
          <Listbox.List
            onKeyDown={useRender ? undefined : handleKeyDown}
            render={
              useRender
                ? (props) => <div {...mergeProps(props, { onKeyDown: handleKeyDown })} />
                : undefined
            }
          >
            <Listbox.Item value="a">a</Listbox.Item>
            <Listbox.Item value="b">b</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));

      const itemA = screen.getByRole('option', { name: 'a' });
      const itemB = screen.getByRole('option', { name: 'b' });
      await focus(itemA);
      expect(itemA).not.toHaveAttribute('data-selected');
      fireEvent.mouseMove(itemB, { movementX: 1 });
      await user.keyboard(key === 'Enter' ? '{Enter}' : ' ');

      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(itemA).toHaveAttribute('data-highlighted');
      expect(itemA).toHaveAttribute('data-selected');
    });
  });

  // Solid-only: React calls the list's ref with `null` on unmount, clearing `listElement`.
  it('clears the store\'s listElement when the list unmounts', () => {
    let store!: ReturnType<typeof useListboxRootContext>;
    function Probe() {
      store = useListboxRootContext();
      return null;
    }
    const [show, setShow] = createSignal(true);
    render(() => (
      <Listbox.Root>
        <Probe />
        <Show when={show()}>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Show>
      </Listbox.Root>
    ));
    expect(store.state.listElement).toBeInstanceOf(HTMLElement);

    setShow(false);
    flush();
    expect(store.state.listElement).toBe(null);
  });
});
