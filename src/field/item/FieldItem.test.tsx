// Port of packages/react/src/field/item/FieldItem.test.tsx (rewritten for Solid rendering)
// A few direct element checks stay alongside `describeConformance`.
// Dropped (need components not ported yet: Checkbox, CheckboxGroup, Radio, RadioGroup):
// 'disables a wrapped checkbox', 'disables a wrapped radio', 'associates a Field.Item label with a
// parent checkbox'. The Field.Item side of them (disabled state and its own label scope) is
// covered below with Field.Control.
import { expect, vi, describe, it } from 'vitest';
import type { JSX } from '@solidjs/web';
import { render, screen } from 'test-utils';
import { Field } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Field.Item />', () => {
  describeConformance((props) => <Field.Item {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Field.Root>{node()}</Field.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => (
        <Field.Root>
          <Field.Item data-testid="item" ref={(el: HTMLElement) => (element = el)} />
        </Field.Root>
      ));
      expect(screen.getByTestId('item').tagName).toBe('DIV');
      expect(element).toBe(screen.getByTestId('item'));
    });
  });

  describe('prop: disabled', () => {
    it('reflects disabled state on the item', () => {
      const renderItem = vi.fn();
      function renderFieldItem(props: JSX.HTMLAttributes<HTMLDivElement>, state: Field.Item.State) {
        renderItem(state);
        return <div {...props} />;
      }

      render(() => (
        <Field.Root>
          <Field.Item disabled data-testid="item" render={renderFieldItem} />
        </Field.Root>
      ));

      expect(screen.getByTestId('item')).toHaveAttribute('data-disabled');
      expect(renderItem.mock.lastCall?.[0].disabled).toBe(true);
    });

    it('disables the label and description inside the item', () => {
      render(() => (
        <Field.Root>
          <Field.Item disabled>
            <Field.Label data-testid="label">Label</Field.Label>
            <Field.Description data-testid="description">Description</Field.Description>
          </Field.Item>
        </Field.Root>
      ));

      expect(screen.getByTestId('label')).toHaveAttribute('data-disabled');
      expect(screen.getByTestId('description')).toHaveAttribute('data-disabled');
    });
  });

  it('scopes the label association to the item', () => {
    render(() => (
      <Field.Root>
        <Field.Item>
          <Field.Label data-testid="label">Item label</Field.Label>
          <Field.Control data-testid="control" />
        </Field.Item>
      </Field.Root>
    ));

    expect(screen.getByTestId('label')).toHaveAttribute('for', screen.getByTestId('control').id);
    expect(screen.getByTestId('control')).toHaveAttribute(
      'aria-labelledby',
      screen.getByTestId('label').id,
    );
  });
});
