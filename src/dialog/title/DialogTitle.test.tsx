// Port of packages/react/src/dialog/title/DialogTitle.test.tsx
// Dropped: 'does not reference a missing id when the render element removes it' and 'does not
// let an older title without an id clear the newer title': both pass a React element as `render`
// whose own props remove the id; Solid's `render` is a tag or a function whose output props the
// part cannot read (see `src/internals/resolveRenderedId.ts`). The 'id of the render element' case
// passes the id through the part's props to a render function. `setProps` becomes signals.
import { describe, expect, it } from 'vitest';
import { flush, render, screen } from 'test-utils';
import { Show } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { Dialog } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Dialog.Title />', () => {
  describeConformance((props) => <Dialog.Title {...props} />, () => ({
    refInstanceof: window.HTMLHeadingElement,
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
    it('labels the popup with the id of the render element', () => {
      render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>
            <Dialog.Popup>
              <Dialog.Title id="custom" render={(props) => <h2 {...props} />}>
                Title
              </Dialog.Title>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      expect(screen.getByText('Title')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });

  describe('with two titles', () => {
    it('does not let an older title that unmounts clear the newer title', () => {
      const [withOld, setWithOld] = signal(true);
      render(() => (
        <Dialog.Root open modal={false}>
          <Dialog.Portal>
            <Dialog.Popup>
              <Show when={withOld()}>
                <Dialog.Title id="old-title">Old</Dialog.Title>
              </Show>
              <Dialog.Title id="new-title">New</Dialog.Title>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ));

      const popup = screen.getByRole('dialog');
      expect(popup).toHaveAttribute('aria-labelledby', 'new-title');

      setWithOld(false);
      flush();
      expect(popup).toHaveAttribute('aria-labelledby', 'new-title');
    });
  });
});
