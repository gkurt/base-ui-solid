import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { Accordion } from './index';

const Demo = (p: { multiple?: boolean; onValueChange?: any; defaultValue?: any[] }) => (
  <Accordion.Root multiple={p.multiple} onValueChange={p.onValueChange} defaultValue={p.defaultValue}>
    {['a', 'b', 'c'].map((v) => (
      <Accordion.Item value={v} disabled={v === 'c' ? false : undefined}>
        <Accordion.Header>
          <Accordion.Trigger>Trigger {v}</Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Panel>Panel {v}</Accordion.Panel>
      </Accordion.Item>
    ))}
  </Accordion.Root>
);

describe('Accordion', () => {
  it('opens one item at a time by default', () => {
    const onValueChange = vi.fn();
    const { getByText, queryByText } = render(() => <Demo onValueChange={onValueChange} />);
    fireEvent.click(getByText('Trigger a'));
    expect(onValueChange).toHaveBeenLastCalledWith(['a'], expect.objectContaining({ reason: 'trigger-press' }));
    expect(getByText('Panel a')).toHaveAttribute('data-open');
    expect(getByText('Panel a')).toHaveAttribute('role', 'region');
    expect(getByText('Panel a')).toHaveAttribute('aria-labelledby', getByText('Trigger a').id);
    expect(getByText('Trigger a')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(getByText('Trigger b'));
    expect(onValueChange).toHaveBeenLastCalledWith(['b'], expect.anything());
    expect(getByText('Trigger a')).toHaveAttribute('aria-expanded', 'false');
    expect(queryByText('Panel b')).toHaveAttribute('data-open');
  });

  it('supports multiple and closing', () => {
    const onValueChange = vi.fn();
    const { getByText } = render(() => <Demo multiple onValueChange={onValueChange} defaultValue={['a']} />);
    fireEvent.click(getByText('Trigger b'));
    expect(onValueChange).toHaveBeenLastCalledWith(['a', 'b'], expect.anything());
    fireEvent.click(getByText('Trigger a'));
    expect(onValueChange).toHaveBeenLastCalledWith(['b'], expect.anything());
  });

  it('marks items with index and open state', () => {
    const { getByText } = render(() => <Demo defaultValue={['b']} />);
    const item = getByText('Trigger b').closest('[data-accordion-item]')!;
    expect(item).toHaveAttribute('data-index', '1');
    expect(item).toHaveAttribute('data-open');
    expect(getByText('Trigger b')).toHaveAttribute('data-panel-open');
  });

  it('moves focus between triggers with arrow keys (looping)', () => {
    const { getByText } = render(() => <Demo />);
    const a = getByText('Trigger a');
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(getByText('Trigger b'));
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(getByText('Trigger c'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(a);
  });

  it('keeps hiddenUntilFound panels in the DOM', () => {
    const { getByText } = render(() => (
      <Accordion.Root hiddenUntilFound>
        <Accordion.Item>
          <Accordion.Trigger>T</Accordion.Trigger>
          <Accordion.Panel>Hidden</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));
    expect(getByText('Hidden')).toHaveAttribute('hidden', 'until-found');
  });
});
