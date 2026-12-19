// Port of packages/react/src/menu/group/MenuGroup.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.Group />', () => {
  describeConformance((props) => <Menu.Group {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div with the `group` role', () => {
    render(() => <Menu.Group />);
    expect(screen.getByRole('group')).toBeVisible();
    expect(screen.getByRole('group').tagName).toBe('DIV');
  });
});
