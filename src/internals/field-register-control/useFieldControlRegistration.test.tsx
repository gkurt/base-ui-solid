// Solid tests for useFieldControlRegistration / useRegisterFieldControl (upstream covers them
// through the Field and Form component tests).
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, flush } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { DEFAULT_FIELD_ROOT_CONTEXT, FieldRootContext } from '../field-root-context/FieldRootContext';
import { FormContext } from '../form-context/FormContext';
import { useFieldControlRegistration } from './useFieldControlRegistration';
import { useRegisterFieldControl } from './useRegisterFieldControl';

function setup() {
  const formRef = { current: { fields: new Map<string, any>() } };
  const formContext: FormContext = {
    elementRef: { current: null },
    formRef,
    errors: {},
    clearErrors: () => {},
    validationMode: 'onSubmit',
    submitCountRef: { current: 0 },
  };
  const change = vi.fn();
  const commit = vi.fn();
  let validityData!: () => any;
  let registeredName!: () => string | undefined;

  function Root(props: { name?: string; children: JSX.Element }) {
    const [validity, setValidityData] = signal<any>(DEFAULT_FIELD_ROOT_CONTEXT.validityData);
    const [name, setRegisteredFieldName] = signal<string | undefined>();
    validityData = validity;
    registeredName = name;
    const [validate, register] = useFieldControlRegistration({
      change,
      commit,
      get invalid() {
        return false;
      },
      markedDirtyRef: { current: false },
      get name() {
        return props.name;
      },
      setRegisteredFieldName,
      registeredFieldIdRef: { current: undefined },
      setValidityData,
      get validityData() {
        return validity();
      },
    });
    const context: FieldRootContext = {
      ...DEFAULT_FIELD_ROOT_CONTEXT,
      setValidityData,
      registerFieldControl: register,
      validation: { ...DEFAULT_FIELD_ROOT_CONTEXT.validation, commit: validate as any },
    };
    return <FieldRootContext value={context}>{props.children}</FieldRootContext>;
  }

  function Control(props: { id: string; value: unknown; name?: string; enabled?: boolean }) {
    const controlRef = { current: null as HTMLInputElement | null };
    useRegisterFieldControl(
      controlRef,
      () => props.id,
      () => props.value,
      undefined,
      () => props.enabled ?? true,
      () => props.name,
    );
    return <input ref={(el) => (controlRef.current = el)} />;
  }

  function Form(props: { children: JSX.Element }) {
    return <FormContext value={formContext}>{props.children}</FormContext>;
  }

  return {
    formRef,
    change,
    commit,
    Root,
    Control,
    Form,
    validityData: () => validityData(),
    registeredName: () => registeredName(),
  };
}

describe('useFieldControlRegistration', () => {
  it('registers the control in the form and captures the initial value once', () => {
    const t = setup();
    const [value, setValue] = createSignal('a');
    render(() => (
      <t.Form>
        <t.Root>
          <t.Control id="control" name="field" value={value()} />
        </t.Root>
      </t.Form>
    ));

    const entry = t.formRef.current.fields.get('control');
    expect(entry).toBeDefined();
    expect(entry.name).toBe('field');
    expect(entry.getValue()).toBe('a');
    expect(t.registeredName()).toBe('field');
    expect(t.validityData().initialValue).toBe('a');

    setValue('b');
    flush();
    expect(t.formRef.current.fields.get('control').getValue()).toBe('b');
    expect(t.validityData().initialValue).toBe('a');
    expect([...t.formRef.current.fields.keys()]).toEqual(['control']);
  });

  it('prefers the field name over the control name', () => {
    const t = setup();
    render(() => (
      <t.Form>
        <t.Root name="root-name">
          <t.Control id="control" name="control-name" value="x" />
        </t.Root>
      </t.Form>
    ));
    expect(t.formRef.current.fields.get('control').name).toBe('root-name');
    expect(t.registeredName()).toBe(undefined);
  });

  it('validate commits the registered value', () => {
    const t = setup();
    render(() => (
      <t.Form>
        <t.Root>
          <t.Control id="control" value="v" />
        </t.Root>
      </t.Form>
    ));
    t.formRef.current.fields.get('control').validate();
    expect(t.commit).toHaveBeenCalledWith('v');
  });

  it('unregisters when the control unmounts or is disabled', () => {
    const t = setup();
    const [show, setShow] = createSignal(true);
    const [enabled, setEnabled] = createSignal(true);
    render(() => (
      <t.Form>
        <t.Root>
          <Show when={show()}>
            <t.Control id="control" value="v" enabled={enabled()} />
          </Show>
        </t.Root>
      </t.Form>
    ));
    expect(t.formRef.current.fields.has('control')).toBe(true);

    setEnabled(false);
    flush();
    expect(t.formRef.current.fields.has('control')).toBe(false);
    expect(t.change).toHaveBeenLastCalledWith(undefined, true);

    setEnabled(true);
    flush();
    expect(t.formRef.current.fields.has('control')).toBe(true);

    setShow(false);
    flush();
    expect(t.formRef.current.fields.has('control')).toBe(false);
  });

  it('moves the registration when the control id changes', () => {
    const t = setup();
    const [id, setId] = createSignal('one');
    render(() => (
      <t.Form>
        <t.Root>
          <t.Control id={id()} value="v" />
        </t.Root>
      </t.Form>
    ));
    expect([...t.formRef.current.fields.keys()]).toEqual(['one']);
    setId('two');
    flush();
    expect([...t.formRef.current.fields.keys()]).toEqual(['two']);
  });
});
