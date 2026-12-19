// Port of packages/react/src/listbox/item-indicator/ListboxItemIndicator.test.tsx
import { expect, describe, it } from 'vitest';
import { fireEvent, screen } from 'test-utils';
import { ListboxPreview as Listbox } from '..';
import { render } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Listbox.ItemIndicator />', () => {
  describeConformance((props) => <Listbox.ItemIndicator keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Item value="a">{node()}</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      ));
    },
  }));

  function TestListbox(props: { keepMounted?: boolean }) {
    return (
      <Listbox.Root defaultValue="a">
        <Listbox.List>
          <Listbox.Item value="a">
            a
            <Listbox.ItemIndicator keepMounted={props.keepMounted} data-testid="indicator-a" />
          </Listbox.Item>
          <Listbox.Item value="b">
            b
            <Listbox.ItemIndicator keepMounted={props.keepMounted} data-testid="indicator-b" />
          </Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    );
  }

  it('renders only in the selected item', () => {
    render(TestListbox, {});

    expect(screen.getByTestId('indicator-a')).toHaveAttribute('data-selected');
    expect(screen.queryByTestId('indicator-b')).toBe(null);
  });

  it('moves to the item that becomes selected', () => {
    render(TestListbox, {});

    fireEvent.click(screen.getByRole('option', { name: 'b' }));

    expect(screen.queryByTestId('indicator-a')).toBe(null);
    expect(screen.getByTestId('indicator-b')).toHaveAttribute('data-selected');
  });

  describe('prop: keepMounted', () => {
    it('keeps the indicator of unselected items in the DOM', () => {
      render(TestListbox, { keepMounted: true });

      expect(screen.getByTestId('indicator-a')).toHaveAttribute('data-selected');
      expect(screen.getByTestId('indicator-b')).not.toHaveAttribute('data-selected');
    });
  });
});
