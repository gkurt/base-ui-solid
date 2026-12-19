// Port of packages/react/src/field/label/FieldLabel.test.tsx
// Dropped: 'does not reference a missing id when the render element removes it' and 'labels the
// control with the id prop when the render element id goes away': both change the id through a
// React element `render` prop (`render={<label id={undefined} />}`), whose props Solid has no
// counterpart for (PORTING.md: resolvers that read `render.props` reduce to the component's own
// props).
// 'labels the control with the id of the render element' passes the id on the part and renders it
// through a `render` function; 'does not warn when the render function returns no element' renders
// through a function that returns `null` (upstream: a `forwardRef` component returning `null`).
import { expect, describe, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, fireEvent } from 'test-utils';
import { Field } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Field.Label />', () => {
  describeConformance((props) => <Field.Label {...props} />, () => ({
    refInstanceof: window.HTMLLabelElement,
    testRenderPropWith: 'label',
    render(node) {
      return render(() => <Field.Root>{node()}</Field.Root>);
    },
  }));

  it('should set htmlFor referencing the control automatically', () => {
    render(() => (
      <Field.Root data-testid="field">
        <Field.Control />
        <Field.Label data-testid="label">Label</Field.Label>
      </Field.Root>
    ));

    expect(screen.getByTestId('label')).toHaveAttribute('for', screen.getByRole('textbox').id);
  });

  it('when nativeLabel={false}, clicking focuses the associated control', () => {
    render(() => (
      <Field.Root>
        <Field.Control data-testid="control" />
        <Field.Label nativeLabel={false} render="div" data-testid="label">
          Label
        </Field.Label>
      </Field.Root>
    ));

    const label = screen.getByTestId('label');
    const control = screen.getByTestId('control');

    expect(label).not.toHaveAttribute('for');

    fireEvent.click(label);
    expect(control).toHaveFocus();
  });

  describe('control selection', () => {
    function setup() {
      const [first, setFirst] = createSignal(true);
      const [second, setSecond] = createSignal(true);
      render(() => (
        <Field.Root>
          {first() && <Field.Control id="a" />}
          {second() && <Field.Control id="b" />}
          <Field.Label data-testid="label">Label</Field.Label>
        </Field.Root>
      ));
      return { setFirst, setSecond };
    }

    it('keeps the selected control id when another control unmounts', () => {
      const { setSecond } = setup();

      expect(screen.getByTestId('label')).toHaveAttribute('for', 'a');

      setSecond(false);
      fireEvent.click(document.body);

      expect(screen.getByTestId('label')).toHaveAttribute('for', 'a');
    });

    it('falls over to the remaining control when the selected one unmounts', () => {
      const { setFirst } = setup();

      expect(screen.getByTestId('label')).toHaveAttribute('for', 'a');

      setFirst(false);
      fireEvent.click(document.body);

      expect(screen.getByTestId('label')).toHaveAttribute('for', 'b');
    });
  });

  it('reflects the disabled state from Field.Item', () => {
    render(() => (
      <Field.Root>
        <Field.Item disabled>
          <Field.Label data-testid="label">Label</Field.Label>
        </Field.Item>
      </Field.Root>
    ));

    expect(screen.getByTestId('label')).toHaveAttribute('data-disabled');
  });

  describe('dev warnings', () => {
    it('does not warn by default', () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});

      render(() => (
        <Field.Root>
          <Field.Control />
          <Field.Label>Label</Field.Label>
        </Field.Root>
      ));

      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('does not warn when the render function returns no element', () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});

      render(() => (
        <Field.Root>
          <Field.Label render={() => null}>Label</Field.Label>
        </Field.Root>
      ));

      expect(errorSpy).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('errors if nativeLabel=true but ref is not a label', () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});

      try {
        render(() => (
          <Field.Root>
            <Field.Control />
            <Field.Label nativeLabel render="div">
              Label
            </Field.Label>
          </Field.Root>
        ));

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Base UI: <Field.Label> expected a <label> element because the `nativeLabel` prop is true. ' +
              'Rendering a non-<label> disables native label association, so `htmlFor` will not ' +
              'work. Use a real <label> in the `render` prop, or set `nativeLabel` to `false`.',
          ),
        );
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('errors if nativeLabel=false but ref is a label', () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});

      try {
        render(() => (
          <Field.Root>
            <Field.Control />
            <Field.Label nativeLabel={false}>Label</Field.Label>
          </Field.Root>
        ));

        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Base UI: <Field.Label> expected a non-<label> element because the `nativeLabel` prop is false. ' +
              'Rendering a <label> assumes native label behavior while Base UI treats it as ' +
              'non-native, which can cause unexpected pointer behavior. Use a non-<label> in the ' +
              '`render` prop, or set `nativeLabel` to `true`.',
          ),
        );
      } finally {
        errorSpy.mockRestore();
      }
    });
  });

  describe('prop: render', () => {
    it('labels the control with the id of the render element', () => {
      render(() => (
        <Field.Root>
          <Field.Control />
          <Field.Label id="custom" render={(props) => <label {...props} />}>
            Label
          </Field.Label>
        </Field.Root>
      ));

      expect(screen.getByText('Label')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('textbox')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });

  describe('prop: id', () => {
    it('labels the control with the new id when the id changes', () => {
      const [id, setId] = createSignal('first');
      render(() => (
        <Field.Root>
          <Field.Control />
          <Field.Label id={id()}>Label</Field.Label>
        </Field.Root>
      ));

      expect(screen.getByRole('textbox')).toHaveAttribute('aria-labelledby', 'first');

      setId('second');
      fireEvent.click(document.body);

      expect(screen.getByText('Label')).toHaveAttribute('id', 'second');
      expect(screen.getByRole('textbox')).toHaveAttribute('aria-labelledby', 'second');
    });
  });
});
