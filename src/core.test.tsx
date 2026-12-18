import { render, fireEvent, flush } from 'test-utils';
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
    flush();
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

describe('Switch inside a label', () => {
  it('toggles exactly once per click on the switch or the label text', () => {
    const onChange = vi.fn();
    const { getByRole, getByText } = render(() => (
      <label>
        <Switch.Root onCheckedChange={onChange} />
        Notifications
      </label>
    ));
    fireEvent.click(getByRole('switch'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(getByText('Notifications'));
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });
});

describe('children stability', () => {
  it('does not recreate children when component state changes', () => {
    let created = 0;
    const Child = () => {
      created++;
      return <span>child</span>;
    };
    const { getByRole } = render(() => (
      <Toggle>
        <Child />
      </Toggle>
    ));
    fireEvent.click(getByRole('button'));
    fireEvent.click(getByRole('button'));
    expect(created).toBe(1);
  });
});

describe('Switch.Thumb', () => {
  it('receives state attributes from the root', () => {
    const { getByRole, getByTestId } = render(() => (
      <Switch.Root>
        <Switch.Thumb data-testid="thumb" />
      </Switch.Root>
    ));
    expect(getByTestId('thumb')).toHaveAttribute('data-unchecked');
    fireEvent.click(getByRole('switch'));
    expect(getByTestId('thumb')).toHaveAttribute('data-checked');
  });
});

describe('composite registration', () => {
  it('drops items that unmount on their own', async () => {
    const { ToggleGroup } = await import('./toggle-group');
    const { createSignal } = await import('solid-js');
    const [showB, setShowB] = createSignal(true);
    const { getAllByRole } = render(() => (
      <ToggleGroup>
        <Toggle value="a">A</Toggle>
        {showB() && <Toggle value="b">B</Toggle>}
        <Toggle value="c">C</Toggle>
      </ToggleGroup>
    ));
    await Promise.resolve();
    flush();
    setShowB(false);
    flush();
    const [a, c] = getAllByRole('button');
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(c);
  });
});
