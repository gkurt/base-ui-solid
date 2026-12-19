// Port of packages/react/src/listbox/group/ListboxGroup.test.tsx
// Dropped: `describeConformance` (React conformance suite). `setProps` re-renders through a props
// signal.
import { expect, describe, it } from 'vitest';
import { Show } from 'solid-js';
import { screen } from 'test-utils';
import { ListboxPreview as Listbox } from '..';
import { render } from '../testUtils';

describe('<Listbox.Group />', () => {
  it('associates the label with the group', () => {
    render(() => (
      <Listbox.Root>
        <Listbox.List>
          <Listbox.Group>
            <Listbox.GroupLabel>Fruits</Listbox.GroupLabel>
            <Listbox.Item value="apple">Apple</Listbox.Item>
          </Listbox.Group>
        </Listbox.List>
      </Listbox.Root>
    ));

    expect(screen.getByRole('group')).toHaveAttribute(
      'aria-labelledby',
      screen.getByText('Fruits').id,
    );
    expect(screen.getByRole('group')).toHaveAccessibleName('Fruits');
  });

  it('removes the association when the label unmounts', async () => {
    function App(props: { showLabel: boolean }) {
      return (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Group>
              <Show when={props.showLabel}>
                <Listbox.GroupLabel>Fruits</Listbox.GroupLabel>
              </Show>
              <Listbox.Item value="apple">Apple</Listbox.Item>
            </Listbox.Group>
          </Listbox.List>
        </Listbox.Root>
      );
    }

    const { setProps } = render(App, { showLabel: true });
    expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby');

    await setProps({ showLabel: false });
    expect(screen.getByRole('group')).not.toHaveAttribute('aria-labelledby');
  });
});
