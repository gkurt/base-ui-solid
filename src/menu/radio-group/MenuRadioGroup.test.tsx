// Port of packages/react/src/menu/radio-group/MenuRadioGroup.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.RadioGroup />', () => {
  describeConformance((props) => <Menu.RadioGroup {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div with the `group` role', () => {
    render(() => <Menu.RadioGroup />);
    expect(screen.getByRole('group')).toBeVisible();
    expect(screen.getByRole('group').tagName).toBe('DIV');
  });
});
