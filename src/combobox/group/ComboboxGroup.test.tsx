// Port of packages/react/src/combobox/group/ComboboxGroup.test.tsx
// Adapted: `toBeVisible()` on the label becomes `toBeInTheDocument()`. The positioner has no
// anchor here, so it stays unpositioned with `opacity: 0` (same as upstream's
// `useAnchorPositioning`), which jest-dom's `toBeVisible` treats as hidden.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Combobox } from '..';
import { flushMicrotasks } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.Group />', () => {
  describeConformance((props) => <Combobox.Group {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Combobox.Root open>{node()}</Combobox.Root>);
    },
  }));

  it('should render group with label', async () => {
    render(() => (
      <Combobox.Root open>
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Group>
              <Combobox.GroupLabel>Fruits</Combobox.GroupLabel>
              <Combobox.Item value="apple">Apple</Combobox.Item>
              <Combobox.Item value="banana">Banana</Combobox.Item>
            </Combobox.Group>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));
    await flushMicrotasks();

    expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby');
    expect(screen.getByText('Fruits')).toBeInTheDocument();
  });

  it('should associate label with group', async () => {
    render(() => (
      <Combobox.Root open>
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Group>
              <Combobox.GroupLabel>Vegetables</Combobox.GroupLabel>
              <Combobox.Item value="carrot">Carrot</Combobox.Item>
              <Combobox.Item value="lettuce">Lettuce</Combobox.Item>
            </Combobox.Group>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));
    await flushMicrotasks();

    const Group = screen.getByRole('group');
    const label = screen.getByText('Vegetables');
    expect(Group).toHaveAttribute('aria-labelledby', label.id);
  });
});
