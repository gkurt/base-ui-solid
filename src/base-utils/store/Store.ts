// Port of packages/utils/src/store/Store.ts
//
// Solid: `state` is a stable proxy over the plain state object. Reading a key inside a reactive
// scope (JSX, memo, effect compute) tracks that key; reads elsewhere (handlers, effect bodies)
// are plain reads, exactly like upstream's `store.state`. Writes update the plain object and
// notify listeners synchronously, as upstream; tracked readers see them after the next flush.
// Keys can also be *derived* from an accessor (see ReactStore.useSyncedValue/useControlledProp),
// so props flow into the store in the same flush instead of being relayed by an effect.
import { createSignal, getObserver, untrack } from 'solid-js';
import { useStore } from './useStore';
import { isServer } from '@solidjs/web';

type Listener<T> = (state: T) => void;

/** Solid-only: a key whose value is read from an accessor. */
interface DerivedKey {
  read: () => unknown;
  /** When true, an `undefined` result falls back to the stored value (controlled props). */
  fallback: boolean;
  /**
   * Set for keys a layout effect syncs when its deps change (`ReactStore.useSyncedValuesOnChange`):
   * a value that changes whenever the deps do. A write to the key holds until it changes again.
   */
  token?: (() => unknown) | undefined;
  /** The `token` a write was made under; while it is current, the key reads the stored value. */
  writtenUnder?: { token: unknown } | undefined;
}

/**
 * A data store implementation that allows subscribing to state changes and updating the state.
 * It uses an observer pattern to notify subscribers when the state changes.
 */
export class Store<State> {
  /**
   * Creates a store with the given initial state, constructing the class it is called on.
   * Calling it on a generic base class (e.g. `ReactStore.create(...)`) constructs that
   * class but degrades the inferred instance type to `Store`; use `new` there instead.
   */
  static create<T, This extends Store<T>>(this: new (state: T) => This, state: T): This {
    return new this(state);
  }

  /**
   * The current state of the store.
   * This property is updated immediately when the state changes as a result of calling {@link setState}, {@link update}, or {@link set}.
   * Reading it inside a reactive scope subscribes to the keys read (Solid).
   * The values can be used directly (to avoid subscribing to the store) in effects or event handlers.
   *
   * Do not modify properties in state directly. Instead, use the provided methods to ensure proper state management and listener notification.
   */
  declare readonly state: State;

  declare private raw: State;

  declare private listeners: Set<Listener<State>>;

  // Internal state to handle recursive `setState()` calls
  declare private updateTick: number;

  // Solid: one version signal per key, created when a reactive scope first reads the key.
  declare private keyVersions: Map<PropertyKey, [() => number, (fn: (v: number) => number) => void]>;

  // Solid: keys read from accessors instead of the stored value.
  declare protected derivedKeys: Map<PropertyKey, DerivedKey>;

  constructor(state: State) {
    this.raw = state;
    this.listeners = new Set();
    this.updateTick = 0;
    this.keyVersions = new Map();
    this.derivedKeys = new Map();
    (this as { state: State }).state = createStateProxy(
      this as unknown as Store<object>,
      state as object,
    ) as State;
  }

  /**
   * Registers a listener that will be called whenever the store's state changes.
   *
   * @param fn The listener function to be called on state changes.
   * @returns A function to unsubscribe the listener.
   */
  subscribe = (fn: Listener<State>) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /**
   * Returns the current state of the store.
   */
  getSnapshot = () => {
    return this.state;
  };

  /**
   * Updates the entire store's state and notifies all registered listeners.
   *
   * @param newState The new state to set for the store.
   */
  setState(newState: State) {
    if (this.state === newState || this.raw === newState) {
      return;
    }

    this.holdWrittenKeys(newState as object, (key) =>
      !Object.is((this.raw as Record<PropertyKey, unknown>)[key], (newState as Record<PropertyKey, unknown>)[key]),
    );
    const previous = this.raw;
    this.raw = newState;
    this.bumpChangedKeys(previous, newState);
    this.notifyListeners();
  }

  /**
   * Merges the provided changes into the current state and notifies listeners if there are changes.
   * Each value must match its state key. Pass an exact known subset rather than a broad
   * `Partial<State>`, which may contain `undefined` for required state fields.
   *
   * @param changes An object containing the changes to apply to the current state.
   */
  update<const Key extends keyof State>(changes: Pick<State, Key>) {
    for (const key in changes) {
      if (!Object.is(this.state[key], changes[key])) {
        this.holdWrittenKeys(changes, () => true);
        this.setState({ ...this.raw, ...changes });
        return;
      }
    }
  }

  /**
   * Sets a specific key in the store's state to a new value and notifies listeners if the value has changed.
   *
   * @param key The key in the store's state to update.
   * @param value The new value to set for the specified key.
   */
  set<Key extends keyof State>(key: Key, value: State[Key]) {
    if (!Object.is(this.state[key], value)) {
      this.holdWrittenKeys({ [key]: value }, () => true);
      this.setState({ ...this.raw, [key]: value });
    }
  }

  /**
   * Gives the state a new reference and updates all registered listeners.
   */
  notifyAll() {
    const newState = { ...this.raw };
    this.setState(newState);
    for (const [, [, setVersion]] of this.keyVersions) {
      setVersion((v) => v + 1);
    }
  }

  use<F extends (...args: any) => any>(selector: F, ...args: SelectorArgs<F>): () => ReturnType<F>;

  use(selector: any, a1?: unknown, a2?: unknown, a3?: unknown) {
    return useStore(this, selector, a1, a2, a3);
  }

  /** @internal Solid: calls the listeners (also used when a derived key's source changes). */
  protected notifyListeners() {
    this.updateTick += 1;

    const currentTick = this.updateTick;
    for (const listener of this.listeners) {
      if (currentTick !== this.updateTick) {
        // If the tick has changed, a recursive `setState` call has been made,
        // and it has already notified all listeners.
        return;
      }
      listener(this.state);
    }
  }

  /** @internal Solid: reads a key through the proxy. */
  readKey(key: PropertyKey): unknown {
    const tracking = getObserver() != null;
    const derived = this.derivedKeys.get(key);
    if (derived) {
      if (derived.token) {
        const token = tracking ? derived.token() : untrack(derived.token);
        if (tracking) {
          this.versionOf(key)[0]();
        }
        if (derived.writtenUnder && Object.is(derived.writtenUnder.token, token)) {
          return (this.raw as Record<PropertyKey, unknown>)[key];
        }
      }
      const value = tracking ? derived.read() : untrack(derived.read);
      if (value !== undefined || !derived.fallback) {
        return value;
      }
    }
    if (tracking) {
      this.versionOf(key)[0]();
    }
    return (this.raw as Record<PropertyKey, unknown>)[key];
  }

  /**
   * @internal Solid: the value `key` reads while its source (a `useSyncedValuesOnChange` value)
   * holds `sourceValue`, without reading the source. For a source that computes `key` from the
   * key's own value.
   */
  readKeyUnder(key: PropertyKey, sourceValue: Record<PropertyKey, unknown>): unknown {
    const derived = this.derivedKeys.get(key);
    const held = derived?.writtenUnder && Object.is(derived.writtenUnder.token, sourceValue);
    const value = sourceValue[key];
    return derived?.token && !held && value !== undefined
      ? value
      : (this.raw as Record<PropertyKey, unknown>)[key];
  }

  /** @internal */
  rawKeys(): PropertyKey[] {
    return Reflect.ownKeys(this.raw as object);
  }

  /**
   * @internal Solid: a plain copy of `state` as it reads now (synced keys included), untracked.
   * Equal to `{ ...store.state }` without going through the proxy's traps for every key.
   */
  copyState(): State {
    const raw = this.raw as Record<PropertyKey, unknown>;
    if (this.derivedKeys.size === 0) {
      return { ...raw } as State;
    }
    const copy: Record<PropertyKey, unknown> = {};
    untrack(() => {
      for (const key of Reflect.ownKeys(raw)) {
        copy[key] = this.readKey(key);
      }
    });
    return copy as State;
  }

  /** @internal Solid: whether the stored state has `key` (without listing every key). */
  hasRawKey(key: PropertyKey): boolean {
    return Object.prototype.hasOwnProperty.call(this.raw, key);
  }

  /**
   * Solid: a write to a key synced with `useSyncedValuesOnChange` holds until its deps change
   * again. `written` tells which of `changes`' keys the write sets.
   */
  private holdWrittenKeys(changes: object, written: (key: PropertyKey) => boolean) {
    // Walks the (few) synced keys rather than every key of `changes`, which is often a whole state.
    for (const [key, derived] of this.derivedKeys) {
      if (derived.token && Object.prototype.hasOwnProperty.call(changes, key) && written(key)) {
        const token = untrack(derived.token);
        const held = derived.writtenUnder && Object.is(derived.writtenUnder.token, token);
        // Storing the value the key already reads from its source (a commit replaying the state
        // as it reads) changes nothing until the source changes, when a hold would end anyway.
        if (
          !held &&
          Object.is((changes as Record<PropertyKey, unknown>)[key], untrack(derived.read))
        ) {
          continue;
        }
        derived.writtenUnder = { token };
        // The stored value may already equal the write while the key read its source.
        this.touchKey(key);
      }
    }
  }

  /** @internal Solid: re-runs the tracked readers of `key` (its source changed outside `setState`). */
  protected touchKey(key: PropertyKey) {
    // A server render runs once, so there is no reader to re-run (and Solid warns on the write).
    if (isServer) {
      return;
    }
    this.keyVersions.get(key)?.[1]((v) => v + 1);
  }

  /** @internal Solid: stores a value without notifying (the readers already see it). */
  protected writeRawKey(key: PropertyKey, value: unknown) {
    this.raw = { ...this.raw, [key]: value };
  }

  private versionOf(key: PropertyKey) {
    let version = this.keyVersions.get(key);
    if (!version) {
      // Solid: named after the key so dev diagnostics name the store field.
      version = createSignal(0, { ownedWrite: true, name: `store.${String(key)}` }) as unknown as [
        () => number,
        (fn: (v: number) => number) => void,
      ];
      this.keyVersions.set(key, version);
    }
    return version;
  }

  private bumpChangedKeys(previous: State, next: State) {
    const prev = previous as Record<PropertyKey, unknown>;
    const curr = next as Record<PropertyKey, unknown>;
    // As in `touchKey`: the values are stored already, and a server render re-runs no reader.
    if (isServer) {
      return;
    }
    for (const [key, [, setVersion]] of this.keyVersions) {
      if (!Object.is(prev[key as string], curr[key as string]) && !this.readsSource(key)) {
        setVersion((v) => v + 1);
      }
    }
  }

  /**
   * Whether `key` reads its synced source rather than the stored value. Its readers track the
   * source, so storing a value they already see must not re-run them a flush later.
   */
  private readsSource(key: PropertyKey): boolean {
    const derived = this.derivedKeys.get(key);
    if (!derived) {
      return false;
    }
    if (derived.token) {
      const token = untrack(derived.token);
      if (derived.writtenUnder && Object.is(derived.writtenUnder.token, token)) {
        return false;
      }
    }
    return !derived.fallback || untrack(derived.read) !== undefined;
  }
}

function createStateProxy(store: Store<object>, initialState: object): object {
  // A frozen initial state (`NullStore`) is the proxy's target, so `Object.isFrozen(store.state)`
  // holds as upstream, where `state` is that object. Such a store never replaces its state, so the
  // target's own keys and values stay those of the stored object, as the proxy invariants require.
  const frozen = Object.isFrozen(initialState);
  return new Proxy(frozen ? initialState : {}, {
      get(_, key) {
        return store.readKey(key);
      },
      has(_, key) {
        return store.hasRawKey(key);
      },
      ownKeys(target) {
        if (frozen) {
          return Reflect.ownKeys(target);
        }
        return store.rawKeys() as Array<string | symbol>;
      },
      getOwnPropertyDescriptor(target, key) {
        if (frozen) {
          return Reflect.getOwnPropertyDescriptor(target, key);
        }
        if (!store.hasRawKey(key)) {
          return undefined;
        }
        return { configurable: true, enumerable: true, writable: false, value: store.readKey(key) };
      },
      set() {
        throw new Error('Base UI: Do not modify `store.state` directly. Use `set`, `update` or `setState`.');
      },
    });
}

export type ReadonlyStore<State> = Pick<Store<State>, 'getSnapshot' | 'subscribe' | 'state'>;

type SelectorArgs<Selector> = Selector extends (...params: infer Params) => any
  ? Tail<Params>
  : never;

type Tail<T extends readonly any[]> = T extends readonly [any, ...infer Rest] ? Rest : [];
