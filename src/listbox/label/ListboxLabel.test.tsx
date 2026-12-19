// Port of packages/react/src/listbox/label/ListboxLabel.test.tsx
// Dropped: 'labels the list with the id of a custom rendered element' (reads the id from a React
// element's props in `render`, which has no Solid counterpart; see PORTING.md). `setProps`
// re-renders through a props signal.
import { expect, describe, it } from 'vitest';
import { Show } from 'solid-js';
import { fireEvent, screen } from 'test-utils';
import { ListboxPreview as Listbox } from '..';
import { Field } from '../../field';
import { render } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Listbox.Label />', () => {
  describeConformance((props) => <Listbox.Label {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Listbox.Root>{node()}</Listbox.Root>);
    },
  }));

  it('should wire aria-labelledby from Listbox.Label to Listbox.List', () => {
    render(() => (
      <Listbox.Root>
        <Listbox.Label>Choose one</Listbox.Label>
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const list = screen.getByRole('listbox');
    const labelId = list.getAttribute('aria-labelledby');
    expect(labelId).not.toBeNull();

    const label = document.getElementById(labelId!);
    expect(label).toHaveTextContent('Choose one');
  });

  it('stops labelling the list when it unmounts', async () => {
    function App(props: { labelled: boolean }) {
      return (
        <Listbox.Root>
          <Show when={props.labelled}>
            <Listbox.Label>Choose one</Listbox.Label>
          </Show>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    const { setProps } = render(App, { labelled: true });
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-labelledby');

    await setProps({ labelled: false });

    expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-labelledby');
  });

  it('labels and focuses a list that has its own id', () => {
    render(() => (
      <Listbox.Root>
        <Listbox.Label>Artists</Listbox.Label>
        <Listbox.List id="artists">
          <Listbox.Item value="a">a</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    const list = screen.getByRole('listbox', { name: 'Artists' });
    expect(list).toHaveAttribute('id', 'artists');
    const item = screen.getByRole('option', { name: 'a' });
    expect(item).not.toHaveFocus();

    fireEvent.click(screen.getByText('Artists'));

    expect(item).toHaveFocus();
  });

  it('does not focus a disabled list when pressed', async () => {
    const { user } = render(() => (
      <Listbox.Root disabled>
        <Listbox.Label>Artists</Listbox.Label>
        <Listbox.List>
          <Listbox.Item value="a">a</Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ));

    await user.click(screen.getByText('Artists'));

    expect(screen.getByRole('listbox')).not.toHaveFocus();
    expect(screen.getByRole('option')).not.toHaveFocus();
  });


  it('leaves the label of an enclosing Field to the Field control', () => {
    render(() => (
      <Field.Root>
        <Field.Label>Name</Field.Label>
        <Field.Control />
        <Listbox.Root>
          <Listbox.Label>Fonts</Listbox.Label>
          <Listbox.List>
            <Listbox.Item value="a">a</Listbox.Item>
          </Listbox.List>
        </Listbox.Root>
      </Field.Root>
    ));

    expect(screen.getByRole('textbox')).toHaveAccessibleName('Name');
    expect(screen.getByRole('listbox')).toHaveAccessibleName('Fonts');
  });
});
