// Port of packages/utils/src/useControlled.test.tsx
// Solid: `controlled` is an accessor and the hook returns an accessor; `setProps`/`rerender`
// become signal writes; `toErrorDev` becomes a `console.error` spy; `act` becomes `flush`.
// Dropped: the `prop: defaultValue` "warns when changed after initial rendering", "should warn
// only when defaultValue changes", "should warn only when defaultValue has functions/components
// and changes" and "should not fail on null values" cases, and the `setProps` half of "does not
// warn when controlled": the port reads `default` once at setup (a Solid component body runs
// once, and callers pass `untrack`ed defaults), so a later default change cannot reach the hook
// and the default-change warning has no counterpart. "does not throw when defaultValue has React
// elements" uses a Solid element instead.
import { expect, describe, it, vi, afterEach } from 'vitest';
import { createSignal, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, flush } from 'test-utils';
import { useControlled } from './useControlled';

interface TestComponentChildrenArgument {
  value: Accessor<number | string | object | null | undefined>;
  setValue: (value: number | string | ((prev: any) => any)) => void;
}

interface TestComponentProps {
  value?: number | string;
  defaultValue?: number | string | object | null;
  children: (parames: TestComponentChildrenArgument) => JSX.Element;
}

function TestComponent(props: TestComponentProps) {
  const [value, setValue] = useControlled<any>({
    controlled: () => props.value,
    default: props.defaultValue,
    name: 'TestComponent',
  });
  return props.children({ value, setValue });
}

describe('useControlled', () => {
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  afterEach(() => {
    errorSpy.mockClear();
  });

  it('works correctly when is not controlled', () => {
    let valueState!: Accessor<unknown>;
    let setValueState!: (value: number | string) => void;
    render(() => (
      <TestComponent defaultValue={1}>
        {({ value, setValue }) => {
          valueState = value;
          setValueState = setValue;
          return null;
        }}
      </TestComponent>
    ));
    expect(valueState()).toBe(1);

    setValueState(2);
    flush();

    expect(valueState()).toBe(2);
  });

  it('works correctly when is controlled', () => {
    let valueState!: Accessor<unknown>;
    render(() => (
      <TestComponent value={1}>
        {({ value }) => {
          valueState = value;
          return null;
        }}
      </TestComponent>
    ));
    expect(valueState()).toBe(1);
  });

  it('warns when switching from uncontrolled to controlled', () => {
    const [value, setValue] = createSignal<string | undefined>(undefined);
    render(() => <TestComponent value={value()}>{() => null}</TestComponent>);
    expect(errorSpy).not.toHaveBeenCalled();

    setValue('foobar');
    flush();

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain(
      'Base UI: A component is changing the uncontrolled value state of TestComponent to be controlled.',
    );
  });

  it('warns and falls back to the default when switching from controlled to uncontrolled', () => {
    const [controlled, setControlled] = createSignal<string | undefined>('foobar');
    let result!: [Accessor<string>, (value: string) => void];

    function TestHook() {
      result = useControlled({
        controlled,
        default: 'default',
        name: 'TestHook',
      });
      return null;
    }

    render(() => <TestHook />);
    expect(errorSpy).not.toHaveBeenCalled();

    expect(result[0]()).toBe('foobar');

    setControlled(undefined);
    flush();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain(
      'Base UI: A component is changing the controlled value state of TestHook to be uncontrolled.',
    );

    expect(result[0]()).toBe('default');

    result[1]('next');
    flush();

    expect(result[0]()).toBe('default');
  });

  describe('prop: defaultValue', () => {
    it('stores a function default value instead of calling it', () => {
      const defaultValue = () => 'called';
      let result!: Accessor<unknown>;

      function TestHook() {
        [result] = useControlled<unknown>({
          controlled: () => undefined,
          default: defaultValue,
          name: 'TestComponent',
        });
        return null;
      }

      render(() => <TestHook />);

      expect(result()).toBe(defaultValue);
    });

    it('does not warn when controlled', () => {
      render(() => (
        <TestComponent value={1} defaultValue={0}>
          {() => null}
        </TestComponent>
      ));
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('does not warn when NaN', () => {
      render(() => <TestComponent defaultValue={NaN}>{() => null}</TestComponent>);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('does not warn when an array', () => {
      function TestComponentArray() {
        useControlled({
          controlled: () => undefined,
          default: [],
          name: 'TestComponent',
        });
        return null;
      }

      render(() => <TestComponentArray />);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('does not throw when defaultValue has elements', () => {
      function TestComponentArray() {
        useControlled({
          controlled: () => undefined,
          default: {
            value: <span />,
          },
          name: 'TestComponent',
        });
        return null;
      }

      render(() => <TestComponentArray />);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('does not throw when defaultValue has function', () => {
      const fn = () => 100;

      function TestComponentArray() {
        useControlled({
          controlled: () => undefined,
          default: {
            value: fn,
          },
          name: 'TestComponent',
        });
        return null;
      }

      render(() => <TestComponentArray />);
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('does not throw when defaultValue has bigint', () => {
      function TestComponentBigInt() {
        useControlled({
          controlled: () => undefined,
          default: 1n,
          name: 'TestComponent',
        });
        return null;
      }

      render(() => <TestComponentBigInt />);
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });
});
