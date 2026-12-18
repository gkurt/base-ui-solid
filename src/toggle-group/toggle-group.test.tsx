import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { ToggleGroup } from './index';
import { Toggle } from '../toggle';

describe('ToggleGroup', () => {
  it('single mode keeps one pressed', () => {
    const onValueChange = vi.fn();
    const { getAllByRole } = render(() => (
      <ToggleGroup defaultValue={['left']} onValueChange={onValueChange}>
        <Toggle value="left">L</Toggle>
        <Toggle value="center">C</Toggle>
        <Toggle value="right">R</Toggle>
      </ToggleGroup>
    ));
    const [l, c] = getAllByRole('button');
    expect(l).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(c);
    expect(onValueChange).toHaveBeenCalledWith(['center'], expect.anything());
    expect(l).toHaveAttribute('aria-pressed', 'false');
    expect(c).toHaveAttribute('data-pressed');
    fireEvent.click(c);
    expect(c).toHaveAttribute('aria-pressed', 'false');
  });

  it('multiple mode and roving focus', () => {
    const { getAllByRole } = render(() => (
      <ToggleGroup multiple>
        <Toggle value="b">B</Toggle>
        <Toggle value="i">I</Toggle>
        <Toggle value="u">U</Toggle>
      </ToggleGroup>
    ));
    const [b, i, u] = getAllByRole('button');
    fireEvent.click(b);
    fireEvent.click(u);
    expect(b).toHaveAttribute('aria-pressed', 'true');
    expect(u).toHaveAttribute('aria-pressed', 'true');
    expect(b).toHaveAttribute('tabindex', '0');
    expect(i).toHaveAttribute('tabindex', '-1');
    b.focus();
    fireEvent.keyDown(b, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(i);
    fireEvent.keyDown(i, { key: 'End' });
    expect(document.activeElement).toBe(u);
  });
});
