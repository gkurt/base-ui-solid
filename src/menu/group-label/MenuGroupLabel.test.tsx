// Port of packages/react/src/menu/group-label/MenuGroupLabel.test.tsx
//
// Solid: rewritten against `test-utils`. `rerender` becomes signals; React `key` remounts become
// `<Show>` toggles. `render={<Menu.RadioGroup />}` becomes a `render` callback.
// 'labels the group with the id of the render element' passes the id on the part and renders it
// through a `render` function (as PopoverTitle/DialogTitle do).
//
// Dropped:
// - prop: render > does not reference a missing id when the render element removes it: it removes
//   the id through a React element `render` prop (`render={<div id={undefined} />}`); a Solid
//   `render` is a tag name or an opaque callback, never an element whose `id` prop could be read
//   (see internals/resolveRenderedId.ts).
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { flush, render, screen } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { MenuGroupContext } from '../group/MenuGroupContext';

const testContext: MenuGroupContext = () => {};

function OpenMenu(props: { children: JSX.Element }) {
  return (
    <Menu.Root open>
      <Menu.Portal>
        <Menu.Positioner>
          <Menu.Popup>{props.children}</Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

describe('<Menu.GroupLabel />', () => {
  describeConformance((props) => <Menu.GroupLabel {...props} />, () => ({
    render: (node) => {
      return render(() => (
        <MenuGroupContext value={testContext}>{node()}</MenuGroupContext>
      ));
    },
    refInstanceof: window.HTMLDivElement,
  }));

  it('throws when rendered outside Menu.Group or Menu.RadioGroup', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Menu.GroupLabel />)).toThrow(
        'MenuGroupContext is missing. Menu group parts must be used within <Menu.Group> or <Menu.RadioGroup>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('a11y attributes', () => {
    it('is hidden from the accessibility tree by default', () => {
      render(() => (
        <OpenMenu>
          <Menu.Group>
            <Menu.GroupLabel>Test group</Menu.GroupLabel>
          </Menu.Group>
        </OpenMenu>
      ));

      const groupLabel = screen.getByText('Test group');
      expect(groupLabel).toHaveAttribute('aria-hidden', 'true');
    });

    it('allows overriding aria-hidden', () => {
      render(() => (
        <OpenMenu>
          <Menu.Group>
            <Menu.GroupLabel aria-hidden={undefined}>Test group</Menu.GroupLabel>
          </Menu.Group>
        </OpenMenu>
      ));

      const groupLabel = screen.getByText('Test group');
      expect(groupLabel).not.toHaveAttribute('aria-hidden');
    });

    it("should reference the generated id in Group's `aria-labelledby`", () => {
      render(() => (
        <OpenMenu>
          <Menu.Group>
            <Menu.GroupLabel>Test group</Menu.GroupLabel>
          </Menu.Group>
        </OpenMenu>
      ));

      const group = screen.getByRole('group');
      const groupLabel = screen.getByText('Test group');

      expect(groupLabel.id).not.toBe('');
      expect(group).toHaveAttribute('aria-labelledby', groupLabel.id);
    });

    it("should reference the provided id in Group's `aria-labelledby`", () => {
      render(() => (
        <OpenMenu>
          <Menu.Group>
            <Menu.GroupLabel id="test-group">Test group</Menu.GroupLabel>
          </Menu.Group>
        </OpenMenu>
      ));

      const group = screen.getByRole('group');
      expect(group).toHaveAttribute('aria-labelledby', 'test-group');
    });

    it("should reference the generated id in RadioGroup's `aria-labelledby`", () => {
      render(() => (
        <OpenMenu>
          <Menu.RadioGroup>
            <Menu.GroupLabel>Test group</Menu.GroupLabel>
          </Menu.RadioGroup>
        </OpenMenu>
      ));

      const radioGroup = screen.getByRole('group');
      const groupLabel = screen.getByText('Test group');

      expect(radioGroup).toHaveAttribute('aria-labelledby', groupLabel.id);
    });

    it("should reference the provided id in RadioGroup's `aria-labelledby`", () => {
      render(() => (
        <OpenMenu>
          <Menu.RadioGroup>
            <Menu.GroupLabel id="test-group">Test group</Menu.GroupLabel>
          </Menu.RadioGroup>
        </OpenMenu>
      ));

      const radioGroup = screen.getByRole('group');
      expect(radioGroup).toHaveAttribute('aria-labelledby', 'test-group');
    });

    it('should support GroupLabel when RadioGroup is rendered as Group', () => {
      render(() => (
        <OpenMenu>
          <Menu.Group render={(props: Record<string, any>) => <Menu.RadioGroup {...props} />}>
            <Menu.GroupLabel>Test group</Menu.GroupLabel>
          </Menu.Group>
        </OpenMenu>
      ));

      const radioGroup = screen.getByRole('group');
      const groupLabel = screen.getByText('Test group');

      expect(radioGroup).toHaveAttribute('aria-labelledby', groupLabel.id);
    });

    it('does not let an older label cleanup clear a newer label', () => {
      const [labels, setLabels] = createSignal<'old' | 'both' | 'new'>('old');
      render(() => (
        <OpenMenu>
          <Menu.Group>
            <Show when={labels() !== 'new'}>
              <Menu.GroupLabel id="old-label">Old</Menu.GroupLabel>
            </Show>
            <Show when={labels() !== 'old'}>
              <Menu.GroupLabel id="new-label">New</Menu.GroupLabel>
            </Show>
          </Menu.Group>
        </OpenMenu>
      ));

      const group = screen.getByRole('group');
      expect(group).toHaveAttribute('aria-labelledby', 'old-label');

      setLabels('both');
      flush();
      expect(group).toHaveAttribute('aria-labelledby', 'new-label');

      setLabels('new');
      flush();
      expect(group).toHaveAttribute('aria-labelledby', 'new-label');
    });
  });

  describe('prop: render', () => {
    it('labels the group with the id of the render element', () => {
      render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>
                <Menu.Group>
                  <Menu.GroupLabel id="custom" render={(props) => <div {...props} />}>
                    Test group
                  </Menu.GroupLabel>
                </Menu.Group>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));

      expect(screen.getByText('Test group')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });
});
