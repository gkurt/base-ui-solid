// Port of packages/react/src/toast/utils/useToastLabelPart.ts
// Solid: runs once and returns the part wrapped in `<Show>` (hence `.tsx`).
// - The children (or the toast's fallback content) are resolved with `children()`, and the part
//   renders when they are renderable or when a `render` function renders it (see
//   `shouldRenderPart`): upstream inspects the rendered React element's children instead.
// - The layout effect that registers the id becomes an effect on `[shouldRender, id]`.
// - The component's `ref` stays in its element props.
import { children as resolveChildren, createEffect, createMemo, omit, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useId } from '../../base-utils/useId';
import { resolveRenderedId } from '../../internals/resolveRenderedId';
import { useRenderElement } from '../../internals/useRenderElement';
import { useToastRootContext } from '../root/ToastRootContext';
import type { ToastTitleProps } from '../title/ToastTitle';
import type { ToastDescriptionProps } from '../description/ToastDescription';
import { shouldRenderPart } from './isRenderableNode';

/**
 * Shared implementation of `Toast.Title` and `Toast.Description`, which only differ by the rendered
 * tag, the fallback content, and which id setter they register with.
 *
 * Mounts the evaluated label element only when it carries renderable content (so a `render` prop's
 * own children count, while a childless styling-only `render` stays conditional), registering the
 * generated id with the root while the part renders.
 */
export function useToastLabelPart(
  componentProps: ToastTitleProps | ToastDescriptionProps,
  tag: 'h2' | 'p',
): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id', 'children');

  const context = useToastRootContext();

  const isTitle = tag === 'h2';
  const setId = isTitle ? context.setTitleId : context.setDescriptionId;
  const children = resolveChildren(
    () =>
      (componentProps.children ??
        (isTitle ? context.toast.title : context.toast.description)) as JSX.Element,
  );

  const idProps = componentProps as { id?: string | undefined };
  const defaultId = useId(() => idProps.id);
  const id = () => resolveRenderedId(idProps, defaultId()) || undefined;

  const shouldRender = createMemo(() => shouldRenderPart(componentProps.render, children()));

  createEffect(
    () => [shouldRender(), id()] as const,
    ([render, currentPartId]) => {
      // An id-less part releases only its own id, in the cleanup of its previous id.
      if (!render || currentPartId === undefined) {
        return undefined;
      }

      setId(currentPartId);
      return () => {
        setId((currentId) => (currentId === currentPartId ? undefined : currentId));
      };
    },
  );

  return (
    <Show when={shouldRender()}>
      {useRenderElement(tag, componentProps, {
        state: {
          get type() {
            return context.toast.type;
          },
        },
        props: [
          elementProps,
          {
            get id() {
              return id();
            },
            get children() {
              return children();
            },
          },
        ],
      })}
    </Show>
  );
}
