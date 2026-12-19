// Port of packages/react/src/toolbar/group/ToolbarGroup.test.tsx
// Dropped: describeConformance (no shared harness yet; a small ref/class/render check stands in).
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Toolbar } from '..';

describe('<Toolbar.Group />', () => {
  it('renders a div with the ref, class and render tag', () => {
    let ref: HTMLElement | undefined;
    render(() => (
      <Toolbar.Root>
        <Toolbar.Group ref={(el) => (ref = el)} class="group" render="section" />
      </Toolbar.Root>
    ));
    const group = screen.getByRole('group');
    expect(group.tagName).toBe('SECTION');
    expect(group).toHaveClass('group');
    expect(ref).toBe(group);
  });

  describe('ARIA attributes', () => {
    it('renders a group', () => {
      render(() => (
        <Toolbar.Root>
          <Toolbar.Group data-testid="group" />
        </Toolbar.Root>
      ));

      expect(screen.getByTestId('group')).toBe(screen.getByRole('group'));
    });
  });

  describe('prop: disabled', () => {
    it('disables all toolbar items except links in the group', () => {
      render(() => (
        <Toolbar.Root>
          <Toolbar.Group disabled>
            <Toolbar.Button />
            <Toolbar.Link href="https://base-ui.com">Link</Toolbar.Link>
            <Toolbar.Input defaultValue="" />
          </Toolbar.Group>
        </Toolbar.Root>
      ));

      [screen.getByRole('button'), screen.getByRole('textbox')].forEach((toolbarItem) => {
        expect(toolbarItem).toHaveAttribute('aria-disabled', 'true');
        expect(toolbarItem).toHaveAttribute('data-disabled');
      });

      expect(screen.getByText('Link')).not.toHaveAttribute('data-disabled');
      expect(screen.getByText('Link')).not.toHaveAttribute('aria-disabled');
    });
  });
});
