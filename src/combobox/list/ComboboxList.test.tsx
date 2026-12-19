// Port of packages/react/src/combobox/list/ComboboxList.test.tsx
import { expect, vi, describe, it } from 'vitest';
import { render, screen } from '../../../test/utils';
import { Combobox } from '..';
import { Autocomplete } from '../../autocomplete';
import { act, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

function SingleItem(props: { rootProps?: Record<string, any>; input?: boolean }) {
  return (
    <Combobox.Root defaultOpen {...(props.rootProps ?? {})}>
      {props.input ? <Combobox.Input /> : null}
      <Combobox.Portal>
        <Combobox.Positioner>
          <Combobox.Popup>
            <Combobox.List>
              <Combobox.Item value="a">a</Combobox.Item>
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function enterEvent() {
  return new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
}

describe('<Combobox.List />', () => {
  describeConformance((props) => <Combobox.List {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Combobox.Root>{node()}</Combobox.Root>);
    },
  }));

  it('sets role=listbox and aria-multiselectable in multiple mode', () => {
    render(() => <SingleItem rootProps={{ multiple: true }} />);

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');
  });

  it('sets aria-readonly on the listbox when the root is readOnly', () => {
    render(() => <SingleItem rootProps={{ readOnly: true }} />);

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-readonly', 'true');
  });

  it('does not set aria-readonly on the grid when the root is readOnly', () => {
    render(() => (
      <Combobox.Root readOnly defaultOpen grid>
        <Combobox.Input data-testid="input" />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Row>
                  <Combobox.Item value="a">a</Combobox.Item>
                </Combobox.Row>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    // `aria-readonly` on a grid describes cell editability, so the combobox carries the state.
    expect(screen.getByRole('grid')).not.toHaveAttribute('aria-readonly');
    expect(screen.getByTestId('input')).toHaveAttribute('aria-readonly', 'true');
  });

  it('does not set aria-readonly on the listbox by default', () => {
    render(() => <SingleItem />);

    expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-readonly');
  });

  it('sets aria-readonly on the Autocomplete listbox when the root is readOnly', () => {
    render(() => (
      <Autocomplete.Root readOnly defaultOpen>
        <Autocomplete.Portal>
          <Autocomplete.Positioner>
            <Autocomplete.Popup>
              <Autocomplete.List>
                <Autocomplete.Item value="a">a</Autocomplete.Item>
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    ));

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-readonly', 'true');
  });

  it('does not prevent Enter when no item is highlighted', async () => {
    render(() => <SingleItem input />);

    const list = screen.getByRole('listbox');
    const event = enterEvent();
    await act(() => list.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
  });

  it('selects the highlighted item with Enter', async () => {
    const onValueChange = vi.fn();
    const user = setupUser();
    render(() => <SingleItem input rootProps={{ onValueChange }} />);

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{ArrowDown}');

    const list = screen.getByRole('listbox');
    await act(() => list.dispatchEvent(enterEvent()));

    expect(onValueChange).toHaveBeenCalledWith('a', expect.anything());
  });

  it.each([{ disabled: true }, { readOnly: true }])(
    'ignores Enter when interaction is disabled: %o',
    async (rootProps) => {
      const onValueChange = vi.fn();
      render(() => <SingleItem rootProps={{ onValueChange, ...rootProps }} />);

      const list = screen.getByRole('listbox');
      await act(() => list.dispatchEvent(enterEvent()));

      expect(onValueChange).not.toHaveBeenCalled();
    },
  );
});
