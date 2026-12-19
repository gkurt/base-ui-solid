// Port of packages/react/src/fieldset/root/FieldsetRoot.test.tsx (rewritten for Solid rendering)
// A few direct checks stay alongside `describeConformance`.
// Dropped (needs components not ported yet, rendered as React elements: RadioGroup,
// CheckboxGroup, Checkbox, Slider): 'passes disabled to rendered Base UI roots'.
import { expect, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, fireEvent } from 'test-utils';
import { Field } from '../../field';
import { Fieldset } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Fieldset.Root />', () => {
  describeConformance((props) => <Fieldset.Root {...props} />, () => ({
    refInstanceof: window.HTMLFieldSetElement,
    render,
  }));

  describe('conformance', () => {
    it('renders a fieldset and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => <Fieldset.Root data-testid="fieldset" ref={(el: HTMLElement) => (element = el)} />);
      expect(screen.getByTestId('fieldset').tagName).toBe('FIELDSET');
      expect(element).toBe(screen.getByTestId('fieldset'));
    });

    it('accepts a class callback with the state', () => {
      render(() => (
        <Fieldset.Root disabled data-testid="fieldset" class={(state) => (state.disabled ? 'off' : 'on')} />
      ));
      expect(screen.getByTestId('fieldset')).toHaveClass('off');
    });
  });

  it('sets the native disabled attribute', () => {
    render(() => (
      <Fieldset.Root disabled data-testid="fieldset">
        <input />
      </Fieldset.Root>
    ));

    expect(screen.getByTestId('fieldset')).toHaveAttribute('disabled');
    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('keeps nested fieldsets disabled when an ancestor fieldset is disabled', () => {
    render(() => (
      <Fieldset.Root disabled>
        <Fieldset.Root>
          <Field.Root>
            <Field.Control data-testid="control" />
          </Field.Root>
        </Fieldset.Root>
      </Fieldset.Root>
    ));

    expect(screen.getByTestId('control')).toHaveAttribute('disabled');
  });

  it('updates nested disabled precedence in both directions', () => {
    function App() {
      const [outerDisabled, setOuterDisabled] = createSignal(false);
      const [innerDisabled, setInnerDisabled] = createSignal(true);

      return (
        <>
          <Fieldset.Root disabled={outerDisabled()}>
            <Fieldset.Root disabled={innerDisabled()}>
              <Field.Root data-testid="root">
                <Field.Control data-testid="control" />
              </Field.Root>
            </Fieldset.Root>
          </Fieldset.Root>
          <button type="button" onClick={() => setOuterDisabled(true)}>
            Disable outer
          </button>
          <button type="button" onClick={() => setInnerDisabled(false)}>
            Enable inner
          </button>
          <button type="button" onClick={() => setOuterDisabled(false)}>
            Enable outer
          </button>
        </>
      );
    }

    render(() => <App />);

    expect(screen.getByTestId('control')).toBeDisabled();
    expect(screen.getByTestId('root')).toHaveAttribute('data-disabled');
    fireEvent.click(screen.getByRole('button', { name: 'Disable outer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enable inner' }));
    expect(screen.getByTestId('control')).toBeDisabled();
    expect(screen.getByTestId('root')).toHaveAttribute('data-disabled');
    fireEvent.click(screen.getByRole('button', { name: 'Enable outer' }));
    expect(screen.getByTestId('control')).not.toBeDisabled();
    expect(screen.getByTestId('root')).not.toHaveAttribute('data-disabled');
  });
});
