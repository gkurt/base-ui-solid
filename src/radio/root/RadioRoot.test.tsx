// Port of packages/react/src/radio/root/RadioRoot.test.tsx
// Solid: rendered with `test-utils`; `setProps` becomes signals; `render={<button />}` becomes a
// render function; `htmlFor` is `for`. A ref and render-function check stay alongside
// `describeConformance`.
// Dropped:
// - "prefers a render element's `aria-label` over an associated label": React-element `render`
//   props (`resolveRenderedAriaLabel` reads the component's own props here, PORTING.md).
import { expect, vi, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Radio } from '..';
import { RadioGroup } from '../../radio-group';
import { Field } from '../../field';
import { describeConformance } from '../../../test/describeConformance';
import { hiddenInputSizeTests } from '../../../test/hiddenInputSizeTests';

describe('<Radio.Root />', () => {
  describeConformance((props) => <Radio.Root value="" {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    testRenderPropWith: 'span',
    button: true,
    render,
  }));

  describe('conformance', () => {
    it('renders a span and forwards the ref', () => {
      let element: HTMLElement | undefined;
      render(() => <Radio.Root value="" data-testid="radio" ref={(el) => (element = el)} />);
      const radio = screen.getByTestId('radio');
      expect(radio.tagName).toBe('SPAN');
      expect(element).toBe(radio);
    });

    it('supports a render function and class callback', () => {
      render(() => (
        <RadioGroup defaultValue="a">
          <Radio.Root
            value="a"
            class={(state) => (state.checked ? 'is-checked' : undefined)}
            render={(props) => <span {...props} data-testid="radio" data-custom="" />}
          />
        </RadioGroup>
      ));
      const radio = screen.getByTestId('radio');
      expect(radio).toHaveAttribute('data-custom');
      expect(radio).toHaveClass('is-checked');
    });
  });

  it('sets checked and unchecked data attributes', () => {
    render(() => (
      <RadioGroup defaultValue="checked">
        <Radio.Root value="checked" data-testid="checked" />
        <Radio.Root value="unchecked" data-testid="unchecked" />
      </RadioGroup>
    ));

    expect(screen.getByTestId('checked')).toHaveAttribute('data-checked');
    expect(screen.getByTestId('checked')).not.toHaveAttribute('data-unchecked');
    expect(screen.getByTestId('unchecked')).toHaveAttribute('data-unchecked');
    expect(screen.getByTestId('unchecked')).not.toHaveAttribute('data-checked');
  });

  it('does not forward `value` prop', () => {
    render(() => (
      <RadioGroup>
        <Radio.Root value="test" data-testid="radio-root" />
      </RadioGroup>
    ));

    expect(screen.getByTestId('radio-root')).not.toHaveAttribute('value');
  });

  it('allows `null` value', () => {
    render(() => (
      <RadioGroup>
        <Radio.Root value={null} data-testid="radio-null" />
        <Radio.Root value="a" data-testid="radio-a" />
      </RadioGroup>
    ));

    const radioNull = screen.getByTestId('radio-null');
    const radioA = screen.getByTestId('radio-a');
    fireEvent.click(radioNull);
    expect(radioNull).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(radioA);
    expect(radioNull).toHaveAttribute('aria-checked', 'false');
  });

  it('associates `id` with the native button when `nativeButton=true`', () => {
    render(() => (
      <div>
        <label data-testid="label" for="myRadio">
          A
        </label>

        <RadioGroup defaultValue="b">
          <Radio.Root
            value="a"
            id="myRadio"
            nativeButton
            render={(props) => <button {...props} />}
            data-testid="a"
          />
          <Radio.Root value="b" data-testid="b" />
        </RadioGroup>
      </div>
    ));

    const radioA = screen.getByTestId('a');
    expect(radioA).toHaveAttribute('id', 'myRadio');

    const hiddenInput = radioA.nextElementSibling as HTMLInputElement | null;
    expect(hiddenInput?.tagName).toBe('INPUT');
    expect(hiddenInput).not.toHaveAttribute('id', 'myRadio');

    expect(radioA).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByTestId('label'));
    expect(radioA).toHaveAttribute('aria-checked', 'true');
  });

  it('sets `aria-labelledby` from a sibling label associated with the hidden input', () => {
    render(() => (
      <div>
        <label for="radio-input">Label</label>
        <RadioGroup>
          <Radio.Root value="a" id="radio-input" />
        </RadioGroup>
      </div>
    ));

    const label = screen.getByText('Label');
    expect(label.id).not.toBe('');
    expect(screen.getByRole('radio')).toHaveAttribute('aria-labelledby', label.id);
  });

  it('updates fallback `aria-labelledby` when the hidden input id changes', async () => {
    function TestCase() {
      const [id, setId] = createSignal('radio-input-a');

      return (
        <>
          <label for="radio-input-a">Label A</label>
          <label for="radio-input-b">Label B</label>
          <RadioGroup>
            <Radio.Root value="a" id={id()} />
          </RadioGroup>
          <button type="button" onClick={() => setId('radio-input-b')}>
            Toggle
          </button>
        </>
      );
    }

    render(() => <TestCase />);

    const radio = screen.getByRole('radio');
    const labelA = screen.getByText('Label A');

    expect(labelA.id).not.toBe('');
    expect(radio).toHaveAttribute('aria-labelledby', labelA.id);

    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));

    const labelB = screen.getByText('Label B');

    await waitFor(() => {
      expect(radio).toHaveAttribute('aria-labelledby', labelB.id);
    });
    expect(labelB.id).not.toBe('');
    expect(labelB.id).not.toBe(labelA.id);
  });

  it('prefers `aria-label` over an associated label', () => {
    render(() => (
      <RadioGroup>
        <label>
          <Radio.Root value="a" aria-label="Apple" />
          Apple
        </label>
      </RadioGroup>
    ));

    const radio = screen.getByRole('radio');
    expect(radio).not.toHaveAttribute('aria-labelledby');
    expect(radio).toHaveAccessibleName('Apple');
  });

  describe('prop: onClick', () => {
    it.each([false, true])(
      'propagates a single click event to ancestors per user click (nativeButton=%s)',
      (nativeButton) => {
        const handleParentClick = vi.fn();
        render(() => (
          <RadioGroup>
            <div onClick={handleParentClick}>
              <Radio.Root
                value="a"
                nativeButton={nativeButton}
                render={nativeButton ? (props) => <button {...props} /> : undefined}
                data-testid="radio"
              />
            </div>
          </RadioGroup>
        ));

        fireEvent.click(screen.getByTestId('radio'));

        expect(handleParentClick).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('radio')).toHaveAttribute('aria-checked', 'true');
      },
    );

    it.each([false, true])(
      'does not propagate to ancestors when stopPropagation() is called (nativeButton=%s)',
      (nativeButton) => {
        const handleParentClick = vi.fn();
        render(() => (
          <RadioGroup>
            <div onClick={handleParentClick}>
              <Radio.Root
                value="a"
                nativeButton={nativeButton}
                render={nativeButton ? (props) => <button {...props} /> : undefined}
                data-testid="radio"
                onClick={(event) => event.stopPropagation()}
              />
            </div>
          </RadioGroup>
        ));

        fireEvent.click(screen.getByTestId('radio'));

        expect(handleParentClick).toHaveBeenCalledTimes(0);
        expect(screen.getByTestId('radio')).toHaveAttribute('aria-checked', 'true');
      },
    );

    it('does not propagate a click to ancestors when selecting with arrow keys', async () => {
      const user = userEvent.setup();
      const handleParentClick = vi.fn();
      render(() => (
        <div onClick={handleParentClick}>
          <RadioGroup defaultValue="a">
            <Radio.Root value="a" data-testid="radio-a" />
            <Radio.Root value="b" data-testid="radio-b" />
          </RadioGroup>
        </div>
      ));

      await user.click(screen.getByTestId('radio-a'));
      flush();
      handleParentClick.mockClear();

      await user.keyboard('{ArrowDown}');
      await Promise.resolve();
      flush();

      expect(screen.getByTestId('radio-b')).toHaveAttribute('aria-checked', 'true');
      expect(handleParentClick).toHaveBeenCalledTimes(0);
    });
  });

  describe('prop: disabled', () => {
    it('uses aria-disabled instead of HTML disabled', () => {
      render(() => (
        <RadioGroup>
          <Radio.Root value="a" disabled data-testid="radio" />
        </RadioGroup>
      ));

      const radio = screen.getByTestId('radio');
      expect(radio).not.toHaveAttribute('disabled');
      expect(radio).toHaveAttribute('aria-disabled', 'true');
    });

    it('does not acquire the field focused state when focused programmatically', () => {
      render(() => (
        <Field.Root data-testid="field">
          <Radio.Root value="a" disabled data-testid="radio" />
        </Field.Root>
      ));

      const radio = screen.getByTestId('radio');

      radio.focus();
      flush();

      expect(radio).toHaveFocus();
      expect(screen.getByTestId('field')).not.toHaveAttribute('data-focused');
    });

    it('tabs to the first enabled radio when the checked native button is disabled', async () => {
      const user = userEvent.setup();
      render(() => (
        <RadioGroup defaultValue="b">
          <Radio.Root value="a" disabled nativeButton render={(props) => <button {...props} />}>
            A
          </Radio.Root>
          <Radio.Root value="b" disabled nativeButton render={(props) => <button {...props} />}>
            B
          </Radio.Root>
          <Radio.Root value="c" nativeButton render={(props) => <button {...props} />}>
            C
          </Radio.Root>
        </RadioGroup>
      ));

      const [a, b, c] = screen.getAllByRole('radio');
      expect([a.tabIndex, b.tabIndex, c.tabIndex]).toEqual([-1, -1, 0]);
      await user.tab();
      flush();
      expect(c).toHaveFocus();
      expect(b).toBeChecked();
    });

    it('moves the tab stop as radios become available or unavailable', () => {
      const [enabled, setEnabled] = createSignal<string[]>([]);
      render(() => (
        <RadioGroup defaultValue="b">
          <Radio.Root value="a" disabled={!enabled().includes('a')} />
          <Radio.Root value="b" disabled={!enabled().includes('b')} />
        </RadioGroup>
      ));
      const [a, b] = screen.getAllByRole('radio');
      expect([a.tabIndex, b.tabIndex]).toEqual([-1, 0]);

      setEnabled(['a']);
      flush();
      expect([a.tabIndex, b.tabIndex]).toEqual([0, -1]);

      setEnabled(['a', 'b']);
      flush();
      expect([a.tabIndex, b.tabIndex]).toEqual([-1, 0]);

      setEnabled(['a']);
      flush();
      expect([a.tabIndex, b.tabIndex]).toEqual([0, -1]);
    });
  });

  describe('prop: readOnly', () => {
    it('acquires the field focused state on focus', () => {
      render(() => (
        <Field.Root data-testid="field">
          <Radio.Root value="a" readOnly data-testid="radio" />
        </Field.Root>
      ));

      screen.getByTestId('radio').focus();
      flush();

      expect(screen.getByTestId('field')).toHaveAttribute('data-focused', '');
    });
  });

  hiddenInputSizeTests({
    createComponent: (props) => (
      <RadioGroup {...props}>
        <Radio.Root value="a" />
      </RadioGroup>
    ),
  });
});
