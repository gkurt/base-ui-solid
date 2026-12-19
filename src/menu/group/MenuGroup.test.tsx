// Port of packages/react/src/menu/group/MenuGroup.test.tsx
//
// Solid: rewritten against `test-utils`. Dropped: the shared conformance suite.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Menu } from '..';

describe('<Menu.Group />', () => {
  it('renders a div with the `group` role', () => {
    render(() => <Menu.Group />);
    expect(screen.getByRole('group')).toBeVisible();
    expect(screen.getByRole('group').tagName).toBe('DIV');
  });
});
