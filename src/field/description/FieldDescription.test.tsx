// Port of packages/react/src/field/description/FieldDescription.test.tsx
// Dropped:
// - 'does not reference a missing id when the render element removes it': it removes the id through
//   a React element `render` prop (`render={<p id={undefined} />}`), whose props Solid has no
//   counterpart for (PORTING.md: resolvers that read `render.props` reduce to the component's own
//   props).
// 'describes the control with the id of the render element' passes the id on the part and renders
// it through a `render` function.
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Field } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Field.Description />', () => {
  describeConformance((props) => <Field.Description {...props} />, () => ({
    refInstanceof: window.HTMLParagraphElement,
    render(node) {
      return render(() => <Field.Root>{node()}</Field.Root>);
    },
  }));

  it('should set aria-describedby on the control automatically', () => {
    render(() => (
      <Field.Root>
        <Field.Control />
        <Field.Description>Message</Field.Description>
      </Field.Root>
    ));

    expect(screen.getByRole('textbox')).toHaveAttribute(
      'aria-describedby',
      screen.getByText('Message').id,
    );
  });

  it('should preserve user aria-describedby values on the control', () => {
    render(() => (
      <Field.Root>
        <Field.Control aria-describedby="external-description" />
        <Field.Description>Message</Field.Description>
      </Field.Root>
    ));

    expect(screen.getByRole('textbox').getAttribute('aria-describedby')).toBe(
      `external-description ${screen.getByText('Message').id}`,
    );
  });

  it('does not register an empty description id', () => {
    render(() => (
      <Field.Root>
        <Field.Control aria-describedby="external-description" />
        <Field.Description id="">Message</Field.Description>
      </Field.Root>
    ));

    expect(screen.getByRole('textbox')).toHaveAttribute('aria-describedby', 'external-description');
  });

  it('reflects the disabled state from Field.Item', () => {
    render(() => (
      <Field.Root>
        <Field.Item disabled>
          <Field.Description data-testid="description">Message</Field.Description>
        </Field.Item>
      </Field.Root>
    ));

    expect(screen.getByTestId('description')).toHaveAttribute('data-disabled');
  });

  describe('prop: render', () => {
    it('describes the control with the id of the render element', () => {
      render(() => (
        <Field.Root>
          <Field.Control />
          <Field.Description id="custom" render={(props) => <p {...props} />}>
            Message
          </Field.Description>
        </Field.Root>
      ));

      expect(screen.getByText('Message')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('textbox')).toHaveAttribute('aria-describedby', 'custom');
    });
  });
});
