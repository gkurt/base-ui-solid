// Port of packages/react/src/internals/composite/list/CompositeList.tsx
// Solid: the owner does not re-render, so `requestFlush` (upstream: `useForcedRerendering`) bumps
// a version signal that the flush effect tracks. Item refs run before their nodes are connected,
// so the flush runs in the effect phase, after mount, like upstream's layout effect.
import { createEffect, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../../base-utils/signal';
import { CompositeListContext } from './CompositeListContext';
import type { CompositeListContextValue } from './CompositeListContext';
import { CompositeListModel } from './CompositeListModel';
import type { CompositeListModelParameters } from './CompositeListModel';

export type { CompositeMetadata } from './CompositeListModel';

/**
 * Tracks the items registered through the returned context and keeps `elementsRef` and
 * `labelsRef` ordered by index. Render the value with `CompositeListContext.Provider`.
 */
export function useCompositeList<Metadata>(
  params: UseCompositeListParameters<Metadata>,
): CompositeListContextValue<Metadata> {
  // Solid: `useForcedRerendering` -> a version signal the flush effect tracks.
  const [version, setVersion] = signal(0);
  const requestFlush = () => setVersion((v) => v + 1);
  const list = untrack(
    () =>
      new CompositeListModel<Metadata>({
        elementsRef: params.elementsRef,
        labelsRef: params.labelsRef,
        requestFlush,
      }),
  );

  // Item refs attach before this effect runs, so flushing here rebuilds the refs before paint
  // and while the originating React event is still inside `act()` in tests.
  createEffect(
    () => {
      version();
      return [params.elementsRef, params.labelsRef, params.onMapChange] as const;
    },
    ([elementsRef, labelsRef, onMapChange]) => {
      list.onMapChange = onMapChange;
      list.setRefs(elementsRef, labelsRef);

      if (list.dirty) {
        list.flush();
      }
    },
  );

  onCleanup(() => list.dispose());

  return list.context;
}

/**
 * Provides context for a list of items in a composite component.
 */
export function CompositeList<Metadata>(props: CompositeList.Props<Metadata>) {
  const context = useCompositeList(props);

  return <CompositeListContext value={context}>{props.children}</CompositeListContext>;
}

export interface CompositeListState {}

export interface UseCompositeListParameters<Metadata> extends Omit<
  CompositeListModelParameters<Metadata>,
  'requestFlush'
> {}

export interface CompositeListProps<Metadata> extends UseCompositeListParameters<Metadata> {
  children: JSX.Element;
}

export namespace CompositeList {
  export type State = CompositeListState;
  export type Props<Metadata> = CompositeListProps<Metadata>;
}
