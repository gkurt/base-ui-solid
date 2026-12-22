// Port of packages/react/src/internals/resolveRenderedId.ts
// Solid: `render` is a tag name or a function, never an element whose props could be read, so
// upstream's `React.isValidElement(render)` branch (and `unwrapLazyRenderProp`) has no counterpart.
import { createEffect, onCleanup, untrack, type Accessor } from 'solid-js';
import { idFromProp, type IdProp } from '../base-utils/useId';

interface ResolveRenderedIdProps {
  id?: IdProp;
  render?: unknown;
}

/**
 * Resolves an element's id using the same precedence as `useRenderElement`.
 * Returns `''` when the element renders with an explicitly empty id, which consumers must treat
 * as "no id" rather than falling back to the generated one, so ARIA relationships never reference
 * an id no element carries. Render callbacks are opaque and are expected to use the id passed to
 * them.
 */
export function resolveRenderedId(props: ResolveRenderedIdProps, fallbackId: string | undefined) {
  return idFromProp(props.id) ?? fallbackId;
}

/**
 * Resolves the element's id and returns a ref that publishes it to the owner while mounted.
 * A generated fallback is never published as an override, so removing an explicit id lets the
 * element return to the generated one.
 *
 * Solid: `props` is read lazily (pass the component props or a getter object), `defaultId` is an
 * accessor and the resolved id is returned as an accessor. React re-attaches the ref callback
 * when `registeredId` changes and calls it with `null` on unmount; Solid refs run once, so an
 * effect republishes the id while the element is attached and a cleanup releases it.
 */
export function useRenderedId(
  props: ResolveRenderedIdProps,
  defaultId: Accessor<string | undefined>,
  setId: ((id: string | undefined) => void) | undefined,
) {
  const id = () => resolveRenderedId(props, defaultId());
  const registeredId = () => {
    const resolved = id();
    return resolved === defaultId() ? undefined : resolved;
  };

  let element: HTMLElement | null = null;

  createEffect(
    registeredId,
    (nextRegisteredId) => {
      if (element) {
        setId?.(nextRegisteredId);
      }
    },
    { defer: true },
  );

  onCleanup(() => {
    if (element) {
      element = null;
      setId?.(undefined);
    }
  });

  const ref = (nextElement: HTMLElement | null) => {
    element = nextElement;
    // Read like an event handler: the effect above follows later changes.
    setId?.(nextElement ? untrack(registeredId) : undefined);
  };

  return [id, ref] as const;
}
