// Port of packages/react/src/dialog/description/DialogDescription.test.tsx
// Dropped: 'does not reference a missing id when the render element removes it' and 'does not
// let an older description without an id clear the newer description': both pass a React element as `render`
// whose own props remove the id; Solid's `render` is a tag or a function whose output props the
// part cannot read (see `src/internals/resolveRenderedId.ts`). The 'id of the render element' case
// passes the id through the part's props to a render function. `setProps` becomes signals.
import { describe, expect, it } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { Show } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { Dialog } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Dialog.Description />', () => {
  describeConformance((props) => <Dialog.Description {...props} />, () => ({
    refInstanceof: window.HTMLParagraphElement,
    render: (node) => {
      return render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>
            <Dialog.Popup>{node()}</Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));
    },
  }));

  describe('prop: render', () => {
    it('describes the popup with the id of the render element', () => {
      render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>
            <Dialog.Popup>
              <Dialog.Description id="custom" render={(props) => <p {...props} />}>
                Description
              </Dialog.Description>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      expect(screen.getByText('Description')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', 'custom');
    });
  });

  describe('with two descriptions', () => {
    it('does not let an older description that unmounts clear the newer description', () => {
      const [withOld, setWithOld] = signal(true);
      render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>
            <Dialog.Popup>
              <Show when={withOld()}>
                <Dialog.Description id="old-description">Old</Dialog.Description>
              </Show>
              <Dialog.Description id="new-description">New</Dialog.Description>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const popup = screen.getByRole('dialog');
      expect(popup).toHaveAttribute('aria-describedby', 'new-description');

      setWithOld(false);
      flush();
      expect(popup).toHaveAttribute('aria-describedby', 'new-description');
    });
  });
});
