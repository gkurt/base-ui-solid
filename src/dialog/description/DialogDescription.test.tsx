// Port of packages/react/src/dialog/description/DialogDescription.test.tsx
// Dropped: the cases whose React element `render` prop overrides or removes the id (Solid resolves
// the id from the part's own props, see PORTING.md); the render-prop case below uses a render
// function and the part's own `id`. `setProps` becomes signals.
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

  it('describes the popup with its generated id', () => {
    render(() => (
      <Dialog.Root open modal={false}>
        <Dialog.Portal>
          <Dialog.Popup>
            <Dialog.Description data-testid="part">Text</Dialog.Description>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    ));

    const part = screen.getByTestId('part');
    expect(part.tagName).toBe('P');
    expect(part.id).not.toBe('');
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', part.id);
  });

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
