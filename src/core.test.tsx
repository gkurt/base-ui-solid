import { render, fireEvent } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { Collapsible, Separator, Switch, Toggle } from './index';

describe('core render/merge semantics', () => {
  it('Switch toggles, sets data attributes and supports class functions', () => {
    const onChange = vi.fn();
    const { getByRole } = render(() => (
      <Switch.Root onCheckedChange={onChange} class={(s) => (s.checked ? 'on' : 'off')}>
        <Switch.Thumb data-testid="thumb" />
      </Switch.Root>
    ));
    const sw = getByRole('switch');
    expect(sw).toHaveAttribute('data-unchecked');
    expect(sw).toHaveClass('off');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true, expect.objectContaining({ reason: 'none' }));
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw).toHaveAttribute('data-checked');
    expect(sw).not.toHaveAttribute('data-unchecked');
    expect(sw).toHaveClass('on');
  });

  it('cancel() prevents uncontrolled updates', () => {
    const { getByRole } = render(() => <Switch.Root onCheckedChange={(_, d) => d.cancel()} />);
    fireEvent.click(getByRole('switch'));
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });

  it('controlled Switch follows its prop', () => {
    const [checked, setChecked] = createSignal(true);
    const { getByRole } = render(() => <Switch.Root checked={checked()} />);
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(getByRole('switch'));
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    setChecked(false);
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });

  it('user handlers run first and can preventBaseUIHandler', () => {
    const { getByRole } = render(() => (
      <Toggle onClick={(e: any) => e.preventBaseUIHandler()}>B</Toggle>
    ));
    fireEvent.click(getByRole('button'));
    expect(getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  });

  it('render prop as tag and as function', () => {
    const { container } = render(() => (
      <>
        <Separator render="hr" />
        <Toggle render={(p, s) => <a {...p} data-x={String(s.pressed)} />}>link</Toggle>
      </>
    ));
    expect(container.querySelector('hr')).toHaveAttribute('role', 'separator');
    const a = container.querySelector('a')!;
    expect(a).toHaveAttribute('data-x', 'false');
    fireEvent.click(a);
    expect(a).toHaveAttribute('data-pressed');
    expect(a).toHaveAttribute('data-x', 'true'); // state getters stay reactive inside render functions
  });

  it('Collapsible opens and wires aria', async () => {
    const { getByRole, queryByText } = render(() => (
      <Collapsible.Root>
        <Collapsible.Trigger>Toggle</Collapsible.Trigger>
        <Collapsible.Panel>Content</Collapsible.Panel>
      </Collapsible.Root>
    ));
    expect(queryByText('Content')).toBeNull();
    fireEvent.click(getByRole('button'));
    const panel = queryByText('Content')!;
    expect(panel).toHaveAttribute('data-open');
    expect(getByRole('button')).toHaveAttribute('aria-controls', panel.id);
    expect(getByRole('button')).toHaveAttribute('data-panel-open');
  });
});
