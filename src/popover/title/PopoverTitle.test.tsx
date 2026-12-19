// Port of packages/react/src/popover/title/PopoverTitle.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes signals. The 'conformance' block
// (element, ref, class, style, render function) stays alongside `describeConformance`.
// Dropped:
// - 'does not reference a missing id when the render element removes it' and 'does not let an older
//   title without an id clear the newer title': both remove the id through a React element `render`
//   prop (`render={<h2 id={undefined} />}`), whose props Solid has no counterpart for (PORTING.md:
//   resolvers that read `render.props` reduce to the component's own props).
// 'labels the popup with the id of the render element' passes the id on the part and renders it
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

describe('<Popover.Title />', () => {
  describeConformance((props) => <Popover.Title {...props} />, () => ({
    refInstanceof: window.HTMLHeadingElement,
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
    it('renders an h2 and forwards the ref', () => {
      const ref = vi.fn();
      renderInPopup(() => <Popover.Title data-testid="part" ref={ref} />);
      const part = screen.getByTestId('part');
      expect(part).toBeInstanceOf(window.HTMLHeadingElement);
      expect(ref).toHaveBeenCalledWith(part);
    });

    it('applies `class` and `style`', () => {
      renderInPopup(() => (
        <Popover.Title data-testid="part" class={() => 'from-state'} style={{ color: 'red' }} />
      ));
      const part = screen.getByTestId('part');
      expect(part).toHaveClass('from-state');
      expect(part.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderInPopup(() => (
        <Popover.Title data-testid="part" render={(props) => <h3 {...props} />} />
      ));
      expect(screen.getByTestId('part').tagName).toBe('H3');
    });
  });

  it('labels the popup element with its id', () => {
    renderInPopup(() => <Popover.Title>Title</Popover.Title>);

    const id = document.querySelector('h2')?.id;
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', id);
  });

  describe('prop: id', () => {
    it('labels the popup element with a custom id', () => {
      renderInPopup(() => <Popover.Title id="custom-title">Title</Popover.Title>);

      expect(screen.getByRole('heading')).toHaveAttribute('id', 'custom-title');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', 'custom-title');
    });

    it('keeps the generated id when undefined', () => {
      renderInPopup(() => <Popover.Title id={undefined}>Title</Popover.Title>);

      const title = screen.getByRole('heading');
      expect(title.id).not.toBe('');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', title.id);
    });
  });

  describe('prop: render', () => {
    it('labels the popup with the id of the render element', () => {
      renderInPopup(() => (
        <Popover.Title id="custom" render={(props) => <h2 {...props} />}>
          Title
        </Popover.Title>
      ));

      expect(screen.getByRole('heading')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('dialog')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });

  describe('with two titles', () => {
    it('does not let an older title that unmounts clear the newer title', () => {
      const [withOld, setWithOld] = signal(true);
      renderInPopup(() => (
        <>
          <Show when={withOld()}>
            <Popover.Title id="old-title">Old</Popover.Title>
          </Show>
          <Popover.Title id="new-title">New</Popover.Title>
        </>
      ));

      const popup = screen.getByRole('dialog');
      expect(popup).toHaveAttribute('aria-labelledby', 'new-title');

      setWithOld(false);
      flush();
      expect(popup).toHaveAttribute('aria-labelledby', 'new-title');
    });
  });
});
