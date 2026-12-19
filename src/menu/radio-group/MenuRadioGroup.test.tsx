// Port of packages/react/src/menu/radio-group/MenuRadioGroup.test.tsx
//
// Solid: rewritten against `test-utils`. Dropped: the shared conformance suite.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Menu } from '..';

describe('<Menu.RadioGroup />', () => {
  it('renders a div with the `group` role', () => {
    render(() => <Menu.RadioGroup />);
    expect(screen.getByRole('group')).toBeVisible();
    expect(screen.getByRole('group').tagName).toBe('DIV');
  });
});
