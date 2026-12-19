// Port of packages/react/src/collapsible/trigger/CollapsibleTrigger.test.tsx
// Solid: rendered with `test-utils` (synchronous, so the missing-context error throws from
// `render`); `user` is `@testing-library/user-event`. `render={<span />}` becomes `render="span"`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen } from 'test-utils';
import { Collapsible } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Collapsible.Trigger />', () => {
  it('throws when rendered outside a Collapsible.Root', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Collapsible.Trigger />)).toThrow(
        'CollapsibleRootContext is missing. Collapsible parts must be placed within <Collapsible.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describeConformance((props) => <Collapsible.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render: (node) => render(() => <Collapsible.Root>{node()}</Collapsible.Root>),
  }));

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

  it('stays disabled when the root is disabled and `disabled={false}` is passed', async () => {
    const onOpenChange = vi.fn();
    render(() => (
      <Collapsible.Root disabled onOpenChange={onOpenChange}>
        <Collapsible.Trigger disabled={false}>Trigger</Collapsible.Trigger>
      </Collapsible.Root>
    ));
    const user = userEvent.setup();

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toBeDisabled();

    await user.click(trigger);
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

  it('removes a disabled non-native trigger from the tab order', async () => {
    render(() => (
      <Collapsible.Root disabled>
        <Collapsible.Trigger nativeButton={false} render="span">
          Trigger
        </Collapsible.Trigger>
      </Collapsible.Root>
    ));
    const user = userEvent.setup();

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toHaveAttribute('tabindex', '-1');
    expect(trigger).not.toHaveAttribute('disabled');

    await user.keyboard('[Tab]');
    expect(trigger).not.toHaveFocus();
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
