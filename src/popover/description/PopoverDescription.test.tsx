// Port of packages/react/src/popover/description/PopoverDescription.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes signals. The 'conformance' block
// (element, ref, class, style, render function) stays alongside `describeConformance`.
// Dropped:
// - 'does not reference a missing id when the render element removes it' and 'does not let an older
//   description without an id clear the newer description': both remove the id through a React
//   element `render` prop (`render={<p id={undefined} />}`), whose props Solid has no counterpart for (PORTING.md:
//   resolvers that read `render.props` reduce to the component's own props).
// 'describes the popup with the id of the render element' passes the id on the part and renders it
// through a `render` function.
import { describe, expect, it, vi } from 'vitest';
import { Show } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';

function renderInPopup(node: () => any) {
  return render(() => (
    <Popover.Root open>
      <Popover.Trigger>Trigger</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner>
          <Popover.Popup>{node()}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  ));
}

describe('<Popover.Description />', () => {
  describeConformance((props) => <Popover.Description {...props} />, () => ({
    refInstanceof: window.HTMLParagraphElement,
    render(node) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>{node()}</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    },
  }));

  describe('conformance', () => {
    it('renders a p and forwards the ref', () => {
      const ref = vi.fn();
      renderInPopup(() => <Popover.Description data-testid="part" ref={ref} />);
      const part = screen.getByTestId('part');
      expect(part).toBeInstanceOf(window.HTMLParagraphElement);
      expect(ref).toHaveBeenCalledWith(part);
    });

    it('applies `class` and `style`', () => {
      renderInPopup(() => (
        <Popover.Description data-testid="part" class={() => 'from-state'} style={{ color: 'red' }} />
      ));
      const part = screen.getByTestId('part');
      expect(part).toHaveClass('from-state');
      expect(part.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderInPopup(() => (
        <Popover.Description data-testid="part" render={(props) => <div {...props} />} />
      ));
      expect(screen.getByTestId('part').tagName).toBe("DIV");
    });
  });

  it('describes the popup element with its id', () => {
    renderInPopup(() => <Popover.Description>Description</Popover.Description>);

    const id = document.querySelector('p')?.id;
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', id);
  });

  describe('prop: id', () => {
    it('describes the popup element with a custom id', () => {
      renderInPopup(() => <Popover.Description id="custom-description">Description</Popover.Description>);

      expect(screen.getByText('Description')).toHaveAttribute('id', 'custom-description');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', 'custom-description');
    });

    it('keeps the generated id when undefined', () => {
      renderInPopup(() => <Popover.Description id={undefined}>Description</Popover.Description>);

      const description = screen.getByText('Description');
      expect(description.id).not.toBe('');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', description.id);
    });
  });

  describe('prop: render', () => {
    it('describes the popup with the id of the render element', () => {
      renderInPopup(() => (
        <Popover.Description id="custom" render={(props) => <p {...props} />}>
          Description
        </Popover.Description>
      ));

      expect(screen.getByText('Description')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-describedby', 'custom');
    });
  });

  describe('with two descriptions', () => {
    it('does not let an older description that unmounts clear the newer description', () => {
      const [withOld, setWithOld] = signal(true);
      renderInPopup(() => (
        <>
          <Show when={withOld()}>
            <Popover.Description id="old-description">Old</Popover.Description>
          </Show>
          <Popover.Description id="new-description">New</Popover.Description>
        </>
      ));

      const popup = screen.getByRole('dialog');
      expect(popup).toHaveAttribute('aria-describedby', 'new-description');

      setWithOld(false);
      flush();
      expect(popup).toHaveAttribute('aria-describedby', 'new-description');
    });
  });
});
