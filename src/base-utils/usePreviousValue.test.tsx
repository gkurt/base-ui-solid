// Port of packages/utils/src/usePreviousValue.test.tsx
// Solid: the hook takes and returns an accessor; `setProps` writes a props signal and flushes, and
// `previousValue` is read through the returned accessor. In 'should handle rapid value changes'
// Solid batches the writes until the flush the same way React batches them in `act`.
import { expect, describe, it } from 'vitest';
import { createSignal, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, flush } from 'test-utils';
import { usePreviousValue } from './usePreviousValue';

interface TestComponentProps {
  value: any;
  unrelatedProp?: any;
  children: (previous: Accessor<any>) => JSX.Element;
}

function TestComponent(props: TestComponentProps) {
  const previous = usePreviousValue(() => props.value);
  return props.children(previous);
}

function renderTest(initialProps: { value: any }) {
  let previous!: Accessor<any>;
  const [props, setPropsSignal] = createSignal<{ value: any; unrelatedProp?: any }>(initialProps);
  render(() => (
    <TestComponent value={props().value} unrelatedProp={props().unrelatedProp}>
      {(p) => {
        previous = p;
        return null;
      }}
    </TestComponent>
  ));
  return {
    previousValue: () => previous(),
    setProps(newProps: { value?: any; unrelatedProp?: any }) {
      setPropsSignal((prev) => ({ ...prev, ...newProps }));
    },
  };
}

describe('usePrevious', () => {
  it('should return null on the first render', () => {
    const { previousValue, setProps } = renderTest({ value: 'first' });

    expect(previousValue()).toBe(null);
  });

  it('should return the previous value on subsequent renders', () => {
    const { previousValue, setProps } = renderTest({ value: 'first' });

    expect(previousValue()).toBe(null);

    setProps({ value: 'second' });
    flush();
    expect(previousValue()).toBe('first');

    setProps({ value: 'third' });
    flush();
    expect(previousValue()).toBe('second');
  });

  it('should work with primitive values', () => {
    const { previousValue, setProps } = renderTest({ value: 42 });

    expect(previousValue()).toBe(null);

    setProps({ value: 100 });
    flush();
    expect(previousValue()).toBe(42);

    setProps({ value: true });
    flush();
    expect(previousValue()).toBe(100);

    setProps({ value: false });
    flush();
    expect(previousValue()).toBe(true);
  });

  it('should treat NaN as unchanged', () => {
    const { previousValue, setProps } = renderTest({ value: Number.NaN });

    expect(previousValue()).toBe(null);

    setProps({ value: Number.NaN, unrelatedProp: 1 });
    flush();
    expect(previousValue()).toBe(null);
  });

  it('should return the previous value when changing to NaN', () => {
    const { previousValue, setProps } = renderTest({ value: 1 });

    setProps({ value: Number.NaN });
    flush();
    expect(previousValue()).toBe(1);
  });

  it('should distinguish positive and negative zero', () => {
    const { previousValue, setProps } = renderTest({ value: 0 });

    setProps({ value: -0 });
    flush();
    expect(previousValue()).toBe(0);

    setProps({ value: 0 });
    flush();
    expect(previousValue()).toBe(-0);
  });

  it('should ignore renders where the value does not change', () => {
    const { previousValue, setProps } = renderTest({ value: 'stable' });

    expect(previousValue()).toBe(null);

    setProps({ unrelatedProp: 1 });
    flush();
    expect(previousValue()).toBe(null);

    setProps({ unrelatedProp: 2 });
    flush();
    expect(previousValue()).toBe(null);
  });

  it('should work with object values', () => {
    const obj1 = { a: 1 };
    const obj2 = { b: 2 };
    const obj3 = { c: 3 };

    const { previousValue, setProps } = renderTest({ value: obj1 });

    expect(previousValue()).toBe(null);

    setProps({ value: obj2 });
    flush();
    expect(previousValue()).toBe(obj1);

    setProps({ value: obj3 });
    flush();
    expect(previousValue()).toBe(obj2);
  });

  it('should handle undefined and null values', () => {
    const { previousValue, setProps } = renderTest({ value: undefined });

    expect(previousValue()).toBe(null);

    setProps({ value: null });
    flush();
    expect(previousValue()).toBe(undefined);

    setProps({ value: 'defined' });
    flush();
    expect(previousValue()).toBe(null);

    setProps({ value: undefined });
    flush();
    expect(previousValue()).toBe('defined');
  });

  it('should handle rapid value changes', () => {
    const { previousValue, setProps } = renderTest({ value: 'initial' });

    expect(previousValue()).toBe(null);

    setProps({ value: 'first' });
    setProps({ value: 'second' });
    setProps({ value: 'third' });
    flush();

    // With batching, only the final value 'third' causes a render,
    // so the previous value should be 'initial' (from the first render)
    expect(previousValue()).toBe('initial');
  });

  it('should maintain type safety', () => {
    const { previousValue, setProps } = renderTest({ value: 'hello' });

    expect(previousValue()).toBe(null);

    setProps({ value: 'world' });
    flush();
    expect(previousValue()).toBe('hello');
    expect(typeof previousValue()).toBe('string');
  });
});
