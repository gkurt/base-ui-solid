// Port of packages/react/src/listbox/group-label/ListboxGroupLabel.test.tsx
import { expect, describe, it } from 'vitest';
import { screen } from 'test-utils';
import { ListboxPreview as Listbox } from '..';
import { render } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Listbox.GroupLabel />', () => {
  describeConformance((props) => <Listbox.GroupLabel {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Group>{node()}</Listbox.Group>
          </Listbox.List>
        </Listbox.Root>
      ));
    },
  }));

  describe('a11y attributes', () => {
    it('is hidden from the accessibility tree, since it names the group', () => {
      render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Group>
              <Listbox.GroupLabel>Label</Listbox.GroupLabel>
            </Listbox.Group>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByText('Label')).toHaveAttribute('aria-hidden', 'true');
    });

    it('allows overriding aria-hidden', () => {
      render(() => (
        <Listbox.Root>
          <Listbox.List>
            <Listbox.Group>
              <Listbox.GroupLabel aria-hidden={undefined}>Label</Listbox.GroupLabel>
            </Listbox.Group>
          </Listbox.List>
        </Listbox.Root>
      ));

      expect(screen.getByText('Label')).not.toHaveAttribute('aria-hidden');
    });
  });
});
