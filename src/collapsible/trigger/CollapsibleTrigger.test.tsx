// Port of packages/react/src/collapsible/trigger/CollapsibleTrigger.test.tsx
// Solid: rendered with `test-utils`. A render-function case stays alongside `describeConformance`.
// `render={<span />}` becomes `render="span"`.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from 'test-utils';
import { Collapsible } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Collapsible.Trigger />', () => {
  describeConformance((props) => <Collapsible.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render: (node) => render(() => <Collapsible.Root>{node()}</Collapsible.Root>),
  }));

  it('throws when rendered outside a Collapsible.Root', () => {
    expect(() => render(() => <Collapsible.Trigger />)).toThrow(
      'CollapsibleRootContext is missing. Collapsible parts must be placed within <Collapsible.Root>.',
    );
  });

  it('renders a button and forwards the ref', () => {
    let element: HTMLButtonElement | undefined;
    render(() => (
      <Collapsible.Root>
        <Collapsible.Trigger ref={(el) => (element = el)}>Trigger</Collapsible.Trigger>
      </Collapsible.Root>
    ));
    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('type', 'button');
    expect(element).toBe(trigger);
  });

  it('renders with a render function and passes the state', () => {
    render(() => (
      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger
          render={(props, state) => (
            <button {...props} data-state-open={String(state.open)}>
              Trigger
            </button>
          )}
        />
      </Collapsible.Root>
    ));
    expect(screen.getByRole('button')).toHaveAttribute('data-state-open', 'true');
    expect(screen.getByRole('button')).toHaveAttribute('data-panel-open');
  });

  it('renders the disabled attribute when disabled', () => {
    render(() => (
      <Collapsible.Root disabled>
        <Collapsible.Trigger>Trigger</Collapsible.Trigger>
      </Collapsible.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toBeDisabled();
    expect(trigger).not.toHaveAttribute('aria-disabled');
  });

  it('stays disabled when the root is disabled and `disabled={false}` is passed', () => {
    const onOpenChange = vi.fn();
    render(() => (
      <Collapsible.Root disabled onOpenChange={onOpenChange}>
        <Collapsible.Trigger disabled={false}>Trigger</Collapsible.Trigger>
      </Collapsible.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toBeDisabled();

    fireEvent.click(trigger);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('adds data-disabled when only the trigger is disabled', () => {
    render(() => (
      <Collapsible.Root>
        <Collapsible.Trigger disabled>Trigger</Collapsible.Trigger>
      </Collapsible.Root>
    ));

    expect(screen.getByRole('button', { name: 'Trigger' })).toHaveAttribute('data-disabled');
  });

  it('removes a disabled non-native trigger from the tab order', () => {
    render(() => (
      <Collapsible.Root disabled>
        <Collapsible.Trigger nativeButton={false} render="span">
          Trigger
        </Collapsible.Trigger>
      </Collapsible.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toHaveAttribute('tabindex', '-1');
    expect(trigger).not.toHaveAttribute('disabled');
  });

  it('forwards the id prop', () => {
    render(() => (
      <Collapsible.Root>
        <Collapsible.Trigger id="custom-trigger-id">Trigger</Collapsible.Trigger>
      </Collapsible.Root>
    ));

    expect(screen.getByRole('button', { name: 'Trigger' })).toHaveAttribute(
      'id',
      'custom-trigger-id',
    );
  });
});
