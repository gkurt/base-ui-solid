// Port of packages/react/src/autocomplete/root/AutocompleteRoot.test.tsx (lines 1018-2191:
// prop: onItemHighlighted, prop: autoHighlight (incl. asynchronous items), prop: keepHighlight,
// prop: mode, scroll reset on input value change, prop: filter). The other lines live in
// AutocompleteRoot.test.tsx and AutocompleteRoot.part3.test.tsx.
//
// Dropped:
// - `scroll reset on input value change` (2 cases): `skipIf(isJSDOM)`, they need real layout and
//   scrolling (jsdom's `scrollTop` doesn't scroll).
// Adapted: `setProps` becomes a props signal read through getters; `user` comes from
// `setupUser()`; `act(fn)` becomes the `act` helper; React state becomes signals; `key`ed `.map`
// lists become the List's function children; `React.Fragment` becomes a Solid fragment;
// `style={{ maxHeight: 100 }}` is not needed (its cases are dropped). The repeated
// Portal/Positioner/Popup/List markup is the `ItemsPopup` helper.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '../../../test/utils';
import { signal } from '../../base-utils/signal';
import { Autocomplete } from '..';
import { act, flushMicrotasks, setupUser } from '../../combobox/testUtils';

/**
 * Upstream `setProps`: a props signal the test component reads through getters.
 */
function createProps<T extends Record<string, any>>(initial: T) {
  const [props, set] = signal<T>(initial);
  return {
    props,
    async setProps(next: Partial<T>) {
      set((prev) => ({ ...prev, ...next }));
      await flushMicrotasks();
    },
  };
}

/**
 * The Portal > Positioner > Popup > List markup upstream repeats in each case, rendering one item
 * per entry of the root's `items`.
 */
function ItemsPopup(props: { keepMounted?: boolean }) {
  return (
    <Autocomplete.Portal keepMounted={props.keepMounted}>
      <Autocomplete.Positioner>
        <Autocomplete.Popup>
          <Autocomplete.List>
            {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
          </Autocomplete.List>
        </Autocomplete.Popup>
      </Autocomplete.Positioner>
    </Autocomplete.Portal>
  );
}

describe('<Autocomplete.Root />', () => {
  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('prop: onItemHighlighted', () => {
    it('passes native mouse and pointer events for pointer highlights', async () => {
      const onItemHighlighted = vi.fn();
      render(() => (
        <Autocomplete.Root open onItemHighlighted={onItemHighlighted}>
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  <Autocomplete.Item value="apple">Apple</Autocomplete.Item>
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const option = screen.getByRole('option', { name: 'Apple' });
      const hoverEvent = new MouseEvent('mousemove', { bubbles: true });
      fireEvent(option, hoverEvent);
      await waitFor(() => {
        expect(onItemHighlighted).toHaveBeenLastCalledWith(
          'apple',
          expect.objectContaining({ reason: 'pointer', event: hoverEvent }),
        );
      });
      expect(onItemHighlighted.mock.lastCall?.[1].event).toBe(hoverEvent);

      // Solid: `onPointerLeave` listens to the native `pointerleave` (React derives it from
      // `pointerout`).
      const leaveEvent = new PointerEvent('pointerleave', {
        bubbles: false,
        pointerType: 'mouse',
      });
      fireEvent(option, leaveEvent);
      await waitFor(() => {
        expect(onItemHighlighted).toHaveBeenLastCalledWith(
          undefined,
          expect.objectContaining({ reason: 'pointer', event: leaveEvent }),
        );
      });
      expect(onItemHighlighted.mock.lastCall?.[1].event).toBe(leaveEvent);
    });
  });

  describe('prop: autoHighlight', () => {
    it('calls onItemHighlighted when the popup auto highlights on open', async () => {
      const onItemHighlighted = vi.fn();
      const user = setupUser();

      render(() => (
        <Autocomplete.Root
          items={['alpha', 'alpine', 'beta']}
          autoHighlight
          onItemHighlighted={onItemHighlighted}
        >
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByTestId<HTMLInputElement>('input');
      await user.type(input, 'a');

      const firstOption = await screen.findByRole('option', { name: 'alpha' });
      expect(onItemHighlighted.mock.calls.length).toBeGreaterThan(0);

      const [value, eventDetails] = onItemHighlighted.mock.lastCall ?? [];
      expect(value).toBe('alpha');
      expect(eventDetails.reason).toBe('none');

      await waitFor(() => {
        expect(firstOption).toHaveAttribute('data-highlighted');
      });
    });

    it('highlights the first item when typing and keeps it during filtering', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root autoHighlight>
          <Autocomplete.Input />
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.List>
                  <Autocomplete.Item value="new york">new york</Autocomplete.Item>
                  <Autocomplete.Item value="new york city">new york city</Autocomplete.Item>
                  <Autocomplete.Item value="newcastle">newcastle</Autocomplete.Item>
                </Autocomplete.List>
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      ));

      const input = screen.getByRole('combobox');
      await user.click(input);
      await user.type(input, 'new');

      const newYorkOption = screen.getByRole('option', { name: 'new york' });
      expect(newYorkOption).toHaveAttribute('data-highlighted');
      expect(input.getAttribute('aria-activedescendant')).toBe(newYorkOption.id);

      // Trailing space should not clear highlight if matches remain
      await user.type(input, ' ');

      expect(newYorkOption).toHaveAttribute('data-highlighted');
      expect(input.getAttribute('aria-activedescendant')).toBe(newYorkOption.id);
    });

    it('does not highlight on open via click or when pressing arrow keys initially', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['apple', 'banana']} autoHighlight openOnInputClick>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      fireEvent.click(input);

      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      await user.keyboard('{Escape}');
      await user.click(input);

      expect(input).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('{ArrowUp}');
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant');
      });
    });

    it('highlights the first item when opening via ArrowDown', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['alpha', 'beta', 'gamma']} autoHighlight>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.click(input);
      await user.keyboard('{ArrowDown}');

      const firstOption = await screen.findByRole('option', { name: 'alpha' });
      expect(firstOption).toHaveAttribute('data-highlighted');
      expect(input.getAttribute('aria-activedescendant')).toBe(firstOption.id);
    });

    it('links aria-activedescendant to the highlighted item after filtering', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['feature', 'fix']} autoHighlight>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole('combobox');
      await user.click(input);

      // Type 'f' — both items remain, first should be highlighted
      await user.type(input, 'f');
      const firstOption = screen.getByRole('option', { name: 'feature' });
      expect(firstOption).toHaveAttribute('data-highlighted');
      expect(input.getAttribute('aria-activedescendant')).toBe(firstOption.id);

      // Type 'i' — filters to "fix" and highlight should follow, with ids stable
      await user.type(input, 'i');
      const fixOption = screen.getByRole('option', { name: 'fix' });
      expect(fixOption).toHaveAttribute('data-highlighted');
      expect(input.getAttribute('aria-activedescendant')).toBe(fixOption.id);
    });

    it('does not highlight first/last item when pressing ArrowDown/ArrowUp initially', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['alpha', 'beta', 'gamma']}>
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByTestId<HTMLInputElement>('input');

      await user.click(input);
      expect(input).not.toHaveAttribute('aria-activedescendant');

      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      await user.keyboard('{ArrowDown}');
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-activedescendant');
      });
    });

    it('retains highlight when clearing the query with autoHighlight enabled', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['apple', 'banana', 'cherry']} autoHighlight openOnInputClick>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.click(input);
      await user.type(input, 'ban');

      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));
      expect(input).toHaveAttribute('aria-activedescendant');

      const highlightedBefore = input.getAttribute('aria-activedescendant');
      expect(highlightedBefore).not.toBe(null);

      await user.clear(input);

      await waitFor(() => expect(screen.getByRole('listbox')).not.toBe(null));
      expect(input.getAttribute('aria-activedescendant')).toBe(highlightedBefore);
    });

    it('highlights the first item immediately when behavior is "always"', async () => {
      render(() => (
        <Autocomplete.Root items={['alpha', 'beta', 'gamma']} autoHighlight="always" defaultOpen>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));
      await flushMicrotasks();

      const input = screen.getByRole<HTMLInputElement>('combobox');
      const firstOption = screen.getByRole('option', { name: 'alpha' });

      expect(input).toHaveAttribute('aria-activedescendant', firstOption.id);
      expect(firstOption).toHaveAttribute('data-highlighted');
    });

    it('keeps the latest pointer highlight on outside blur when behavior is "always"', async () => {
      const user = setupUser();
      render(() => (
        <>
          <Autocomplete.Root
            items={['apple', 'banana', 'cherry']}
            autoHighlight="always"
            keepHighlight
            open
            inline
          >
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.List>
              {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
            </Autocomplete.List>
          </Autocomplete.Root>
          <button data-testid="outside">outside</button>
        </>
      ));

      const input = screen.getByTestId<HTMLInputElement>('input');
      const banana = screen.getByRole('option', { name: 'banana' });

      await act(async () => {
        input.focus();
      });

      await user.hover(banana);

      await waitFor(() => {
        expect(banana).toHaveAttribute('data-highlighted');
      });
      expect(input).toHaveAttribute('aria-activedescendant', banana.id);

      const outside = screen.getByTestId('outside');
      fireEvent.pointerDown(outside);
      fireEvent.blur(input, { relatedTarget: outside });
      fireEvent.focus(outside);
      await flushMicrotasks();

      expect(banana).toHaveAttribute('data-highlighted');
      expect(input).toHaveAttribute('aria-activedescendant', banana.id);

      expect(screen.getByRole('option', { name: 'apple' })).not.toHaveAttribute('data-highlighted');
    });

    describe('asynchronous items', () => {
      function renderAsyncAutocomplete(
        initial: { items?: string[]; keepMounted?: boolean; open?: boolean } = {},
      ) {
        const { props, setProps } = createProps({ items: [] as string[], ...initial });
        render(() => (
          <Autocomplete.Root
            items={props().items}
            autoHighlight
            filter={null}
            open={props().open}
          >
            <Autocomplete.Input />
            <Autocomplete.Trigger data-testid="trigger" />
            <Autocomplete.Clear data-testid="clear" />
            <ItemsPopup keepMounted={props().keepMounted} />
          </Autocomplete.Root>
        ));
        return { setProps };
      }

      it('highlights a candidate arriving after typing', async () => {
        const user = setupUser();
        const { setProps } = renderAsyncAutocomplete();
        const input = screen.getByRole('combobox');
        await user.type(input, '32');
        await setProps({ items: ['32', '320'] });

        const option = screen.getByRole('option', { name: '32' });
        expect(option).toHaveAttribute('data-highlighted');
        expect(input).toHaveAttribute('aria-activedescendant', option.id);

        await user.keyboard('{Enter}');
        expect(input).toHaveValue('32');
      });

      it('highlights asynchronous results while an inline input stays focused', async () => {
        const user = setupUser();
        const { props, setProps } = createProps({ items: [] as string[] });
        render(() => (
          <Autocomplete.Root inline defaultOpen autoHighlight items={props().items}>
            <Autocomplete.Input />
            <Autocomplete.List>
              {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
            </Autocomplete.List>
          </Autocomplete.Root>
        ));

        const input = screen.getByRole('combobox');
        await user.type(input, '32');
        await setProps({ items: ['32'] });

        const option = screen.getByRole('option');
        expect(option).toHaveAttribute('data-highlighted');
        expect(input).toHaveAttribute('aria-activedescendant', option.id);
      });

      it.each([true, 'always'] as const)(
        'handles asynchronous results after an inline input blurs with autoHighlight=%s',
        async (autoHighlight) => {
          const user = setupUser();
          const { props, setProps } = createProps({ items: [] as string[] });
          render(() => (
            <>
              <Autocomplete.Root
                inline
                defaultOpen
                autoHighlight={autoHighlight}
                items={props().items}
              >
                <Autocomplete.Input />
                <Autocomplete.List>
                  {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
                </Autocomplete.List>
              </Autocomplete.Root>
              <button type="button">Blur target</button>
            </>
          ));

          const input = screen.getByRole('combobox');
          await user.type(input, '32');
          await user.click(screen.getByRole('button', { name: 'Blur target' }));
          await setProps({ items: ['32'] });

          const option = screen.getByRole('option');
          expect(option.hasAttribute('data-highlighted')).toBe(autoHighlight === 'always');
          expect(input.getAttribute('aria-activedescendant')).toBe(
            autoHighlight === 'always' ? option.id : null,
          );
        },
      );

      it('discards the request when the clear button clears the query', async () => {
        const user = setupUser();
        const { setProps } = renderAsyncAutocomplete();
        const input = screen.getByRole('combobox');
        await user.type(input, '32');
        await user.click(screen.getByTestId('clear'));
        await setProps({ items: ['32'] });

        expect(input).toHaveValue('');
        expect(screen.getByRole('option')).not.toHaveAttribute('data-highlighted');
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });

      it.each([false, true])(
        'discards the request when closing with keepMounted=%s',
        async (keepMounted) => {
          const user = setupUser();
          const { setProps } = renderAsyncAutocomplete({ keepMounted });
          const input = screen.getByRole('combobox');
          await user.type(input, '32');
          await user.keyboard('{Escape}');
          await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'false'));
          await user.click(screen.getByTestId('trigger'));
          await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'true'));
          await setProps({ items: ['32'] });

          expect(input).toHaveValue('32');
          expect(screen.getByRole('option')).not.toHaveAttribute('data-highlighted');
          expect(input).not.toHaveAttribute('aria-activedescendant');
        },
      );

      it('discards the request when a controlled popup closes', async () => {
        const user = setupUser();
        const { setProps } = renderAsyncAutocomplete({ open: true });
        const input = screen.getByRole('combobox');
        await user.type(input, '32');
        await setProps({ open: false });
        await setProps({ open: true });
        await setProps({ open: true, items: ['32'] });

        expect(input).toHaveValue('32');
        expect(screen.getByRole('option')).not.toHaveAttribute('data-highlighted');
        expect(input).not.toHaveAttribute('aria-activedescendant');
      });
    });
  });

  describe('prop: keepHighlight', () => {
    it('keeps the current highlight when the pointer leaves the list', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['apple', 'banana']} autoHighlight keepHighlight>
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(input);
      await user.type(input, 'ap');

      const apple = await screen.findByRole('option', { name: 'apple' });
      await waitFor(() => expect(apple).toHaveAttribute('data-highlighted'));

      // Hovering puts the list into pointer modality, so leaving it runs the reset path.
      await user.hover(apple);

      const outside = document.createElement('div');
      document.body.appendChild(outside);
      fireEvent.pointerLeave(apple, { pointerType: 'mouse', relatedTarget: outside });

      await waitFor(() => expect(apple).toHaveAttribute('data-highlighted'));
      outside.remove();
    });

    it('clears the highlight when the pointer leaves the list without keepHighlight', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['apple', 'banana']} autoHighlight>
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(input);
      await user.type(input, 'ap');

      const apple = await screen.findByRole('option', { name: 'apple' });
      await waitFor(() => expect(apple).toHaveAttribute('data-highlighted'));

      await user.hover(apple);

      const outside = document.createElement('div');
      document.body.appendChild(outside);
      fireEvent.pointerLeave(apple, { pointerType: 'mouse', relatedTarget: outside });

      await waitFor(() => expect(apple).not.toHaveAttribute('data-highlighted'));
      outside.remove();
    });

    it('continues keyboard navigation from the kept highlight after pointer leave', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root items={['apple', 'banana', 'carrot']} autoHighlight keepHighlight>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(input);
      await user.type(input, 'a');

      const apple = await screen.findByRole('option', { name: 'apple' });
      await waitFor(() => expect(apple).toHaveAttribute('data-highlighted'));

      // Hovering puts the list into pointer modality, so leaving it runs the reset path.
      await user.hover(apple);

      const outside = document.createElement('div');
      document.body.appendChild(outside);
      fireEvent.pointerLeave(apple, { pointerType: 'mouse', relatedTarget: outside });

      await user.keyboard('{ArrowDown}');

      const banana = screen.getByRole('option', { name: 'banana' });
      await waitFor(() => expect(banana).toHaveAttribute('data-highlighted'));
      outside.remove();
    });
  });

  describe('prop: mode', () => {
    it.each(['list', 'both'] as const)(
      'mode="%s": uses the locale when applying the default filter',
      async (mode) => {
        const items = ['Isparta', 'İzmir'];
        const user = setupUser();

        render(() => (
          <Autocomplete.Root mode={mode} items={items} locale="tr">
            <Autocomplete.Input />
            <ItemsPopup />
          </Autocomplete.Root>
        ));

        const input = screen.getByRole<HTMLInputElement>('combobox');
        await user.type(input, 'i');

        expect(screen.queryByRole('option', { name: 'Isparta' })).toBe(null);
        expect(screen.getByRole('option', { name: 'İzmir' })).not.toBe(null);
      },
    );

    it('mode="list" (default): no inline overlay, consumer handles filtering', async () => {
      const items = ['apple', 'banana', 'cherry'];
      const user = setupUser();

      render(() => (
        <Autocomplete.Root mode="list" items={items}>
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.click(input);
      await user.type(input, 'a');

      expect(screen.getAllByRole('option')).toHaveLength(2); // apple, banana

      await user.keyboard('{ArrowDown}');

      expect(input.value).toBe('a');
      expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('mode="both": inline overlay + autocomplete handles filtering', async () => {
      const items = ['apple', 'banana', 'cherry'];
      const user = setupUser();

      render(() => (
        <Autocomplete.Root mode="both" items={items}>
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByTestId<HTMLInputElement>('input');

      await user.click(input);
      await user.type(input, 'a');

      expect(screen.getAllByRole('option')).toHaveLength(2); // apple, banana

      await user.keyboard('{ArrowDown}');

      expect(input.value).toBe('apple');
      expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('mode="both": hovering items should not change the inline overlay (preserve temporary value)', async () => {
      const items = ['alpha', 'alpine', 'beta'];
      const user = setupUser();

      render(() => (
        <Autocomplete.Root mode="both" items={items}>
          <Autocomplete.Input data-testid="input" />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.click(input);
      await user.type(input, 'al');

      await user.keyboard('{ArrowDown}');
      expect(input.value).toBe('alpha');

      await user.hover(screen.getByRole('option', { name: 'alpine' }));
      expect(input.value).toBe('alpha');
    });

    function ControlledBoth() {
      const items = ['apple', 'banana'];
      const [value, setValue] = signal('');
      return (
        <div>
          <button type="button" onClick={() => setValue('ba')}>
            update value
          </button>
          <Autocomplete.Root
            mode="both"
            items={items}
            value={value()}
            onValueChange={(next) => setValue(next)}
          >
            <Autocomplete.Input />
            <ItemsPopup />
          </Autocomplete.Root>
        </div>
      );
    }

    it('mode="both": external controlled updates replace the temporary inline value', async () => {
      const user = setupUser();
      render(() => <ControlledBoth />);
      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.type(input, 'a');
      await user.keyboard('{ArrowDown}');
      expect(input.value).toBe('apple');

      fireEvent.click(screen.getByText('update value'));
      expect(input.value).toBe('ba');
    });

    it('mode="both": a completion queued after a pointer highlight does not replace an external controlled update', async () => {
      const user = setupUser();
      render(() => <ControlledBoth />);
      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.type(input, 'a');
      await user.hover(screen.getByRole('option', { name: 'apple' }));
      expect(screen.getByRole('option', { name: 'apple' })).toHaveAttribute('data-highlighted');
      expect(input.value).toBe('a');

      fireEvent.click(screen.getByText('update value'));
      expect(input.value).toBe('ba');
    });

    function StaticItemsPopup() {
      return (
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="apple">apple</Autocomplete.Item>
                <Autocomplete.Item value="banana">banana</Autocomplete.Item>
                <Autocomplete.Item value="cherry">cherry</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      );
    }

    it('mode="inline": static items with inline overlay', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root mode="inline" openOnInputClick>
          <Autocomplete.Input data-testid="input" />
          <StaticItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.click(input);

      await waitFor(() => {
        expect(screen.getAllByRole('option')).toHaveLength(3);
      });

      await user.keyboard('{ArrowDown}');

      await waitFor(() => {
        expect(input.value).toBe('apple');
      });

      await user.type(input, 'b');

      expect(input.value).toBe('appleb');
      expect(screen.getAllByRole('option')).toHaveLength(3);
    });

    it('mode="none": static items without inline overlay', async () => {
      const user = setupUser();
      render(() => (
        <Autocomplete.Root mode="none" openOnInputClick>
          <Autocomplete.Input data-testid="input" />
          <StaticItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');

      await user.click(input);
      await user.keyboard('{ArrowDown}');

      expect(input.value).toBe('');
      expect(screen.getAllByRole('option')).toHaveLength(3);

      await user.type(input, 'x');
      await user.keyboard('{ArrowDown}');

      expect(input.value).toBe('x');
      expect(screen.getAllByRole('option')).toHaveLength(3);
    });
  });

  describe('prop: filter', () => {
    it('mode="both": keeps filtering against the typed query during inline completion', async () => {
      const items = ['apple', 'banana'];
      const filter = vi.fn((item: string, query: string) => item.includes(query));
      const user = setupUser();
      const { props, setProps } = createProps({ items });
      render(() => (
        <Autocomplete.Root mode="both" items={props().items} filter={filter}>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      const input = screen.getByRole<HTMLInputElement>('combobox');
      await user.type(input, 'a');
      await user.keyboard('{ArrowDown}');

      expect(input).toHaveValue('apple');

      filter.mockClear();
      await setProps({ items: [...items, 'apricot'] });

      expect(filter).toHaveBeenCalled();
      expect(filter.mock.calls.every(([, query]) => query === 'a')).toBe(true);
    });

    it('mode="inline": does not call a custom filter', async () => {
      const filter = vi.fn(() => false);
      const user = setupUser();
      render(() => (
        <Autocomplete.Root mode="inline" items={['apple', 'banana']} filter={filter}>
          <Autocomplete.Input />
          <ItemsPopup />
        </Autocomplete.Root>
      ));

      await user.type(screen.getByRole('combobox'), 'a');

      expect(screen.getAllByRole('option')).toHaveLength(2);
      expect(filter).not.toHaveBeenCalled();
    });

    it.each(['list', 'both'] as const)(
      'mode="%s": uses a custom filter instead of the locale-aware default',
      async (mode) => {
        const items = ['Isparta', 'İzmir'];
        const filter = (item: string, query: string) => item[0] === query.toUpperCase();
        const user = setupUser();

        render(() => (
          <Autocomplete.Root mode={mode} items={items} locale="tr" filter={filter}>
            <Autocomplete.Input />
            <ItemsPopup />
          </Autocomplete.Root>
        ));

        const input = screen.getByRole<HTMLInputElement>('combobox');
        await user.type(input, 'i');

        expect(screen.getByRole('option', { name: 'Isparta' })).not.toBe(null);
        expect(screen.queryByRole('option', { name: 'İzmir' })).toBe(null);
      },
    );

    it.each(['list', 'both'] as const)(
      'mode="%s": does not apply default filtering when filter is null',
      async (mode) => {
        interface Movie {
          id: string;
          title: string;
          year: number;
        }

        const asyncResults: Movie[] = [
          { id: '1', title: 'Pulp Fiction', year: 1994 },
          { id: '2', title: 'The Godfather', year: 1972 },
          { id: '3', title: 'The Dark Knight', year: 2008 },
        ];
        const user = setupUser();

        render(() => (
          <Autocomplete.Root
            mode={mode}
            items={asyncResults}
            filter={null}
            itemToStringValue={(movie: Movie) => movie.title}
          >
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Portal>
              <Autocomplete.Positioner>
                <Autocomplete.Popup>
                  <Autocomplete.List>
                    {(movie: Movie) => (
                      <Autocomplete.Item value={movie}>{movie.title}</Autocomplete.Item>
                    )}
                  </Autocomplete.List>
                </Autocomplete.Popup>
              </Autocomplete.Positioner>
            </Autocomplete.Portal>
          </Autocomplete.Root>
        ));

        const input = screen.getByTestId<HTMLInputElement>('input');
        await user.type(input, '1994');

        await waitFor(() => {
          expect(screen.getAllByRole('option')).toHaveLength(3);
        });
        expect(screen.getByRole('option', { name: 'Pulp Fiction' })).not.toBe(null);
        expect(screen.getByRole('option', { name: 'The Godfather' })).not.toBe(null);
        expect(screen.getByRole('option', { name: 'The Dark Knight' })).not.toBe(null);
      },
    );
  });
});
