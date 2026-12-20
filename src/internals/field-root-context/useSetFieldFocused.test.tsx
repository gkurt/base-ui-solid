// Solid tests for useSetFieldFocused (upstream covers it through the Field component tests).
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { render, screen, fireEvent, flush } from 'test-utils';
import {
  DEFAULT_FIELD_ROOT_CONTEXT,
  FieldRootContext,
  useFieldRootContext,
} from './FieldRootContext';
import { useSetFieldFocused } from './useSetFieldFocused';

function createRoot() {
  const setFocused = vi.fn();
  const context: FieldRootContext = {
    ...DEFAULT_FIELD_ROOT_CONTEXT,
    setValidityData: () => {},
    setFocused,
    focusOwnerRef: { current: undefined },
  };
  return { context, setFocused };
}

function Control(props: { disabled?: boolean; testid: string }) {
  const ref = { current: null as HTMLInputElement | null };
  const setFieldFocused = useSetFieldFocused(() => props.disabled, ref);
  return (
    <input
      data-testid={props.testid}
      ref={(el) => (ref.current = el)}
      onFocus={() => setFieldFocused(true)}
      onBlur={() => setFieldFocused(false)}
    />
  );
}

describe('useFieldRootContext', () => {
  it('returns the default context outside Field.Root', () => {
    let context: FieldRootContext | undefined;
    function Probe() {
      context = useFieldRootContext();
      return null;
    }
    render(() => <Probe />);
    expect(context).toBe(DEFAULT_FIELD_ROOT_CONTEXT);
  });

  it('throws outside Field.Root when not optional', () => {
    function Probe() {
      useFieldRootContext(false);
      return null;
    }
    expect(() => render(() => <Probe />)).toThrow(/FieldRootContext is missing/);
  });
});

describe('useSetFieldFocused', () => {
  it('publishes focus and blur', () => {
    const { context, setFocused } = createRoot();
    render(() => (
      <FieldRootContext value={context}>
        <Control testid="a" />
      </FieldRootContext>
    ));
    const input = screen.getByTestId('a');
    setFocused.mockClear();
    fireEvent.focus(input);
    expect(setFocused).toHaveBeenLastCalledWith(true);
    fireEvent.blur(input);
    expect(setFocused).toHaveBeenLastCalledWith(false);
  });

  it('does not publish focus while disabled', () => {
    const { context, setFocused } = createRoot();
    render(() => (
      <FieldRootContext value={context}>
        <Control testid="a" disabled />
      </FieldRootContext>
    ));
    setFocused.mockClear();
    fireEvent.focus(screen.getByTestId('a'));
    expect(setFocused).not.toHaveBeenCalled();
  });

  it('releases the field when the focused control becomes disabled', () => {
    const { context, setFocused } = createRoot();
    const [disabled, setDisabled] = createSignal(false);
    render(() => (
      <FieldRootContext value={context}>
        <Control testid="a" disabled={disabled()} />
      </FieldRootContext>
    ));
    fireEvent.focus(screen.getByTestId('a'));
    expect(setFocused).toHaveBeenLastCalledWith(true);
    setDisabled(true);
    flush();
    expect(setFocused).toHaveBeenLastCalledWith(false);
  });

  it('only lets the focus owner clear the focused state', () => {
    const { context, setFocused } = createRoot();
    const [showB, setShowB] = createSignal(true);
    render(() => (
      <FieldRootContext value={context}>
        <Control testid="a" />
        <Show when={showB()}>
          <Control testid="b" />
        </Show>
      </FieldRootContext>
    ));
    fireEvent.focus(screen.getByTestId('a'));
    setFocused.mockClear();
    // Unmounting a control that does not own focus leaves the field focused.
    setShowB(false);
    flush();
    expect(setFocused).not.toHaveBeenCalled();
  });

  it('records nothing in the shared default context outside Field.Root', () => {
    // A focused control that unmounts while focused would otherwise stay referenced from the
    // module-level default context, and keep its whole tree alive.
    const [shown, setShown] = createSignal(true);
    render(() => (
      <Show when={shown()}>
        <Control testid="lone" />
      </Show>
    ));
    fireEvent.focus(screen.getByTestId('lone'));
    expect(DEFAULT_FIELD_ROOT_CONTEXT.focusOwnerRef.current).toBe(undefined);
    setShown(false);
    flush();
    expect(DEFAULT_FIELD_ROOT_CONTEXT.focusOwnerRef.current).toBe(undefined);
  });
});
