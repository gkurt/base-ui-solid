// Port of packages/react/src/listbox/group-label/ListboxGroupLabel.test.tsx
// Dropped: `describeConformance` (React conformance suite).
import { expect, describe, it } from 'vitest';
import { screen } from 'test-utils';
import { ListboxPreview as Listbox } from '..';
import { render } from '../testUtils';

describe('<Listbox.GroupLabel />', () => {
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
