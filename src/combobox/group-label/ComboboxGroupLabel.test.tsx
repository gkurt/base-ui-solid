// Port of packages/react/src/combobox/group-label/ComboboxGroupLabel.test.tsx
// Dropped:
// - `prop: render` ('labels the group with the id of the render element', 'does not reference a
//   missing id when the render element removes it'): a Solid `render` is a tag name or an opaque
//   callback, never an element whose `id` prop could be read (see internals/resolveRenderedId.ts).
// Adapted: `rerender` becomes a signal and conditional `key`ed labels become `<Show>`.
import { describe, expect, it } from 'vitest';
import { Show } from 'solid-js';
import { render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Combobox } from '..';
import { flushMicrotasks } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Combobox.GroupLabel />', () => {
  describeConformance((props) => <Combobox.GroupLabel {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Combobox.Root open>
          <Combobox.Group>{node()}</Combobox.Group>
        </Combobox.Root>
      ));
    },
  }));

  describe('a11y attributes', () => {
    it('wires to group aria-labelledby', async () => {
      render(() => (
        <Combobox.Root open>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.Group>
                  <Combobox.GroupLabel>Label</Combobox.GroupLabel>
                </Combobox.Group>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));
      await flushMicrotasks();

      const group = screen.getByRole('group');
      const label = screen.getByText('Label');
      expect(group).toHaveAttribute('aria-labelledby', label.id);
    });

    it('is hidden from the accessibility tree by default', async () => {
      render(() => (
        <Combobox.Root open>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.Group>
                  <Combobox.GroupLabel>Label</Combobox.GroupLabel>
                </Combobox.Group>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      expect(screen.getByText('Label')).toHaveAttribute('aria-hidden', 'true');
    });

    it('allows overriding aria-hidden', async () => {
      render(() => (
        <Combobox.Root open>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.Group>
                  <Combobox.GroupLabel aria-hidden={undefined}>Label</Combobox.GroupLabel>
                </Combobox.Group>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));

      expect(screen.getByText('Label')).not.toHaveAttribute('aria-hidden');
    });

    it('uses provided id in aria-labelledby', async () => {
      render(() => (
        <Combobox.Root open>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.Group>
                  <Combobox.GroupLabel id="test-group">Label</Combobox.GroupLabel>
                </Combobox.Group>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));
      await flushMicrotasks();

      const group = screen.getByRole('group');
      expect(group).toHaveAttribute('aria-labelledby', 'test-group');
    });

    it('does not let an older label cleanup clear a newer label', async () => {
      const [labels, setLabels] = signal<'old' | 'both' | 'new'>('old');

      function Test() {
        return (
          <Combobox.Root open>
            <Combobox.Group>
              <Show when={labels() !== 'new'}>
                <Combobox.GroupLabel id="old-label">Old</Combobox.GroupLabel>
              </Show>
              <Show when={labels() !== 'old'}>
                <Combobox.GroupLabel id="new-label">New</Combobox.GroupLabel>
              </Show>
            </Combobox.Group>
          </Combobox.Root>
        );
      }

      render(() => <Test />);
      await flushMicrotasks();

      const group = screen.getByRole('group');
      expect(group).toHaveAttribute('aria-labelledby', 'old-label');

      setLabels('both');
      await flushMicrotasks();
      expect(group).toHaveAttribute('aria-labelledby', 'new-label');

      setLabels('new');
      await flushMicrotasks();
      expect(group).toHaveAttribute('aria-labelledby', 'new-label');
    });
  });
});
