// Port of packages/utils/src/store/ReactStore.ts
//
// Solid: the `use*` methods are called once, at component setup.
// - `useState` returns an accessor.
// - `useSyncedValue(s)` / `useControlledProp` take accessors (or getter objects). The key is
//   *derived* from them, so readers see the new value in the same flush. Listeners (`observe`,
//   `subscribe`) are still notified when the source changes.
// - `useContextCallback` takes an accessor, so the context always calls the latest prop handler.
import { createEffect, createMemo, onCleanup, untrack, type Accessor } from 'solid-js';
import { Store } from './Store';
import { useStore } from './useStore';
import { NOOP } from '../empty';

/**
 * A Store that supports controlled state keys, non-reactive values and provides utility methods for React.
 */
export class ReactStore<
  State extends object,
  Context = Record<string, never>,
  Selectors extends Record<string, SelectorFunction<State>> = Record<string, never>,
> extends Store<State> {
  /**
   * Creates a new ReactStore instance.
   *
   * @param state Initial state of the store.
   * @param context Non-reactive context values.
   * @param selectors Optional selectors for use with `useState`.
   */
  constructor(state: State, context: Context = {} as Context, selectors?: Selectors) {
    super(state);
    this.context = context;
    this.selectors = selectors;
  }

  /**
   * Non-reactive values such as refs, callbacks, etc.
   */
  declare readonly context: Context;

  declare private selectors: Selectors | undefined;

  /**
   * Synchronizes a single external value into the store.
   *
   * Solid: the key is read from `value` from now on (same flush, no effect relay).
   */
  useSyncedValue<Key extends keyof State>(key: Key, value: Accessor<State[Key]>) {
    this.deriveKey(key, value, false);
  }

  /**
   * Synchronizes a single external value into the store and
   * cleans it up (sets to `undefined`) on unmount.
   */
  public useSyncedValueWithCleanup<Key extends KeysAllowingUndefined<State>>(
    key: Key,
    value: Accessor<State[Key]>,
  ) {
    this.deriveKey(key, value, false);
    onCleanup(() => {
      this.derivedKeys.delete(key);
      this.set(key, undefined as State[Key]);
    });
  }

  /**
   * Synchronizes multiple external values into the store.
   * Each value must match its state key. Pass an exact known subset rather than a broad
   * `Partial<State>`, which may contain `undefined` for required state fields.
   *
   * Solid: pass an object with getters, e.g. `{ get disabled() { return props.disabled; } }`.
   *
   * @param statePart An exact subset of state fields to synchronize. Unknown keys are not accepted.
   */
  public useSyncedValues<const Key extends keyof State>(statePart: Pick<State, Key>) {
    for (const key of Object.keys(statePart) as Key[]) {
      this.deriveKey(key, () => statePart[key], false);
    }
  }

  /**
   * Solid-only: the port of a layout effect that writes `values` into the store whenever one of
   * them changes (upstream's `useFloatingRootStore`). The keys read from `values` in the same flush
   * instead of a flush later, so readers of both the source and the key don't run twice. A write
   * through `set`/`update` (e.g. `clearPositioning`) holds until `values` changes again, when the
   * effect would overwrite it. A key whose value is `undefined` keeps the stored value, as the
   * effect skips it.
   *
   * @param keys The keys `values` may set.
   * @param values Accessor of the values; read in a memo compared key by key.
   * @param options.equals `false` when every new object from `values` is a change, even with equal
   * values: a held write then ends whenever `values` returns a new object. `values` returns the
   * same object to keep it.
   */
  useSyncedValuesOnChange<const Key extends keyof State>(
    keys: readonly Key[],
    values: Accessor<Partial<Pick<State, Key>>>,
    options?: { equals?: false },
  ) {
    const snapshot = createMemo(values, {
      equals:
        options?.equals === false
          ? false
          : (a, b) => keys.every((key) => Object.is(a[key], b[key])),
    });
    for (const key of keys) {
      this.deriveKey(key, () => snapshot()[key], true, snapshot);
    }
  }

  /**
   * Registers a controllable prop pair (`controlled`, `defaultValue`) for a specific key. If `controlled`
   * is non-undefined, the store's state at `key` is updated to match `controlled`.
   *
   * Solid: while `controlled()` is defined, the key reads it; otherwise the stored value.
   */
  useControlledProp<Key extends keyof State>(
    key: Key,
    controlled: Accessor<State[Key] | undefined>,
  ): void {
    this.deriveKey(key, controlled, true);

    if (process.env.NODE_ENV !== 'production') {
      const previouslyControlled = untrack(controlled) !== undefined;
      createEffect(
        () => controlled() !== undefined,
        (isControlled) => {
          if (previouslyControlled !== isControlled) {
            console.error(
              `A component is changing the ${
                previouslyControlled ? '' : 'un'
              }controlled state of ${key.toString()} to be ${previouslyControlled ? 'un' : ''}controlled. Elements should not switch from uncontrolled to controlled (or vice versa).`,
            );
          }
        },
      );
    }
  }

  /** Gets the current value from the store using a selector with the provided key.
   *
   * @param key Key of the selector to use.
   */
  select<Key extends keyof Selectors>(
    key: Key,
    ...args: SelectorArgs<Selectors[Key]>
  ): ReturnType<Selectors[Key]>;

  select(key: keyof Selectors, a1?: unknown, a2?: unknown, a3?: unknown) {
    const selector = this.selectors![key];
    return selector(this.state, a1, a2, a3);
  }

  /**
   * Returns a value from the store's state using a selector function.
   * Used to subscribe to specific parts of the state.
   *
   * Solid: returns an accessor.
   *
   * @param key Key of the selector to use.
   */
  useState<Key extends keyof Selectors>(
    key: Key,
    ...args: SelectorArgs<Selectors[Key]>
  ): () => ReturnType<Selectors[Key]>;

  useState(key: keyof Selectors, a1?: unknown, a2?: unknown, a3?: unknown) {
    return useStore(this, this.selectors![key], a1, a2, a3);
  }

  /**
   * Assigns a function to the context.
   *
   * Solid: `fn` is an accessor (usually `() => props.onX`), so the context always calls the
   * latest handler; upstream wraps it with `useStableCallback` for the same reason.
   *
   * @param key Key of the event callback. Must be a function in the context.
   * @param fn Accessor of the function to assign.
   */
  useContextCallback<Key extends ContextFunctionKeys<Context>>(
    key: Key,
    fn: Accessor<ContextFunction<Context, Key> | undefined>,
  ) {
    // The callback can run inside an effect's apply phase: resolve the prop handler untracked.
    const stableFunction = ((...args: unknown[]) =>
      ((untrack(fn) ?? NOOP) as (...a: unknown[]) => unknown)(...args)) as ContextFunction<Context, Key>;
    (this.context as Record<Key, ContextFunction<Context, Key>>)[key] = stableFunction;
  }

  /**
   * Returns a stable setter function for a specific key in the store's state.
   * It's commonly used to pass as a ref callback to elements.
   *
   * @param key Key of the state to set.
   */
  useStateSetter<const Key extends keyof State>(key: Key) {
    return (value: State[Key]) => {
      this.set(key, value);
    };
  }

  /**
   * Observes changes derived from the store's selectors and calls the listener when the selected value changes.
   *
   * @param key Key of the selector to observe.
   * @param listener Listener function called when the selector result changes.
   */
  observe<Key extends keyof Selectors>(
    selector: Key,
    listener: (
      newValue: ReturnType<Selectors[Key]>,
      oldValue: ReturnType<Selectors[Key]>,
      store: this,
    ) => void,
  ): () => void;

  observe<Selector extends ObserveSelector<State>>(
    selector: Selector,
    listener: (newValue: ReturnType<Selector>, oldValue: ReturnType<Selector>, store: this) => void,
  ): () => void;

  observe(
    selector: keyof Selectors | ObserveSelector<State>,
    listener: (newValue: any, oldValue: any, store: this) => void,
  ) {
    let selectFn: ObserveSelector<State>;

    if (typeof selector === 'function') {
      selectFn = selector;
    } else {
      selectFn = this.selectors![selector] as ObserveSelector<State>;
    }

    let prevValue = selectFn(this.state);

    listener(prevValue, prevValue, this);

    return this.subscribe((nextState) => {
      const nextValue = selectFn(nextState);
      if (!Object.is(prevValue, nextValue)) {
        const oldValue = prevValue;
        prevValue = nextValue;
        listener(nextValue, oldValue, this);
      }
    });
  }

  /** Solid-only: makes `key` read from `read`, and notifies listeners when it changes. */
  private deriveKey(
    key: PropertyKey,
    read: () => unknown,
    fallback: boolean,
    token?: () => unknown,
  ) {
    const entry = { read, fallback, token };
    this.derivedKeys.set(key, entry);
    // Readers that tracked the stored value before syncing started must switch to the source.
    this.touchKey(key);
    // A Solid effect re-runs on every notification of its sources, even when `read()` returns an
    // equal value; upstream's `useSyncedValue` effect (deps `[value]`) and `set` only notify on a
    // change, so compare against the last value here.
    // A key with a `token` reads the stored value while a write holds, so compare what it reads.
    const current = token ? () => this.readKey(key) : read;
    let lastValue = untrack(current);
    createEffect(
      () => current(),
      (value) => {
        if (Object.is(value, lastValue)) {
          return;
        }
        lastValue = value;
        // Readers already see the new value through the source. Storing it first keeps the
        // commit below from bumping the key's version, which would re-run them a flush later.
        if (value !== undefined || !fallback) {
          this.writeRawKey(key, value);
        }
        this.notifyListeners();
      },
      { defer: true },
    );
    // When the owner goes away, keep the last value and stop reading its (disposed) source.
    onCleanup(() => {
      if (this.derivedKeys.get(key) !== entry) {
        return;
      }
      const last = untrack(current);
      this.derivedKeys.delete(key);
      if (last !== undefined || !fallback) {
        this.writeRawKey(key, last);
      }
    });
  }
}

type MaybeCallable = (...args: any[]) => any;

type ContextFunctionKeys<Context> = {
  [Key in keyof Context]-?: Extract<Context[Key], MaybeCallable> extends never ? never : Key;
}[keyof Context];

type ContextFunction<Context, Key extends keyof Context> = Extract<Context[Key], MaybeCallable>;

type KeysAllowingUndefined<State> = {
  [Key in keyof State]-?: undefined extends State[Key] ? Key : never;
}[keyof State];

type ObserveSelector<State> = (state: State) => any;

type SelectorFunction<State> = (state: State, ...args: any[]) => any;

type Tail<T extends readonly any[]> = T extends readonly [any, ...infer Rest] ? Rest : [];

type SelectorArgs<Selector> = Selector extends (...params: infer Params) => any
  ? Tail<Params>
  : never;
