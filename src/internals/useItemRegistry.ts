// Port of packages/react/src/internals/useItemRegistry.ts
// Solid: `items` is a getter on the returned object (the snapshot memo); `registerItem` is stable
// as is. "Per React commit" becomes "per flush".
import { createMemo } from 'solid-js';
import { signal } from '../base-utils/signal';

type RegisterItem<Key, Item> = (key: Key, item: Item) => () => void;

/**
 * Collects item registrations into one immutable snapshot per React commit.
 * Also returns the live registry for reads that must include the registrations of the current
 * commit before its snapshot is published.
 */
export function useItemRegistry<Key, Item>(): ItemRegistry<Key, Item> {
  const itemRegistry = new Map<Key, Item>();

  const [registryVersion, setRegistryVersion] = signal(0);

  const isUpdateScheduledRef = { current: false };

  // Item effects can run without their parent rendering. Schedule one synchronous parent
  // update for the whole commit so every registration is included in the next snapshot.
  const scheduleRegistryUpdate = () => {
    if (isUpdateScheduledRef.current) {
      return;
    }

    isUpdateScheduledRef.current = true;
    setRegistryVersion((version) => version + 1);
  };

  const registerItem = (key: Key, item: Item) => {
    itemRegistry.set(key, item);
    scheduleRegistryUpdate();

    return () => {
      itemRegistry.delete(key);
      scheduleRegistryUpdate();
    };
  };

  const registeredItems = createMemo(() => {
    // The mutable registry is stable. Its version explicitly controls when to publish a copy.
    registryVersion();
    // Solid: upstream clears the latch in a layout effect after the commit that rendered the
    // snapshot. Item effects of a flush can run after this memo recomputes, so the latch clears
    // when the copy is taken: a later registration then schedules the next snapshot.
    isUpdateScheduledRef.current = false;
    return new Map(itemRegistry) as ReadonlyMap<Key, Item>;
  });

  return {
    get items() {
      return registeredItems();
    },
    registerItem,
    liveItems: itemRegistry,
  };
}

export interface ItemRegistry<Key, Item> {
  /** The snapshot published after the latest commit's registrations. */
  items: ReadonlyMap<Key, Item>;
  registerItem: RegisterItem<Key, Item>;
  /** The registry itself, including registrations whose snapshot hasn't been published yet. */
  liveItems: ReadonlyMap<Key, Item>;
}
