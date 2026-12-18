// Port of packages/react/src/utils/useRegisteredLabelId.ts
// Solid: `props` is read lazily (pass the component props or a getter object) and the id is
// returned as an accessor. The layout effect becomes a two-phase `createEffect`.
import { createEffect, type Accessor } from 'solid-js';
import { useBaseUiId } from '../internals/useBaseUiId';
import { resolveRenderedId } from '../internals/resolveRenderedId';

type SetStateAction<T> = T | ((prev: T) => T);

export function useRegisteredLabelId(
  props: { id?: string | undefined; render?: unknown },
  setLabelId: (action: SetStateAction<string | undefined>) => void,
): Accessor<string | undefined> {
  const defaultId = useBaseUiId(() => props.id);
  const id = () => resolveRenderedId(props, defaultId()) || undefined;

  createEffect(id, (currentLabelId) => {
    // An id-less label releases only its own id, in the cleanup of its previous id.
    if (currentLabelId === undefined) {
      return undefined;
    }

    setLabelId(currentLabelId);
    return () => {
      setLabelId((currentId) => (currentId === currentLabelId ? undefined : currentId));
    };
  });

  return id;
}
