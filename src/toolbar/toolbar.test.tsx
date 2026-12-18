import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it } from 'vitest';
import { Toolbar } from './index';

describe('Toolbar', () => {
  it('has toolbar semantics and roving focus', () => {
    const { getByRole, getByText } = render(() => (
      <Toolbar.Root>
        <Toolbar.Button>Bold</Toolbar.Button>
        <Toolbar.Separator data-testid="sep" />
        <Toolbar.Group>
          <Toolbar.Button disabled>Italic</Toolbar.Button>
        </Toolbar.Group>
        <Toolbar.Link href="#x">Link</Toolbar.Link>
      </Toolbar.Root>
    ));
    expect(getByRole('toolbar')).toHaveAttribute('aria-orientation', 'horizontal');
    expect(getByRole('separator')).toHaveAttribute('aria-orientation', 'vertical');
    const bold = getByText('Bold');
    expect(bold).toHaveAttribute('tabindex', '0');
    expect(getByText('Italic')).toHaveAttribute('tabindex', '-1');
    // disabled buttons stay focusable (focusableWhenDisabled)
    expect(getByText('Italic')).toHaveAttribute('aria-disabled', 'true');
    expect(getByText('Italic')).toHaveAttribute('data-disabled');
    bold.focus();
    fireEvent.keyDown(bold, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByText('Italic'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByText('Link'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(bold);
  });
});
