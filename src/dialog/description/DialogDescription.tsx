// Port of packages/react/src/dialog/description/DialogDescription.tsx
// Solid: a plain function component; the component's `ref` stays in the element props.
// Solid-only: without a `render` prop the element is rendered with its `id` bound directly and the
// user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useDialogRootContext } from '../root/DialogRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useStoreIdSetter } from '../../utils/useStoreIdSetter';
import type { BaseUIComponentProps } from '../../internals/types';

/**
 * A paragraph with additional information about the dialog.
 * Renders a `<p>` element.
 *
 * Documentation: [Base UI Dialog](https://base-ui.com/react/components/dialog)
 */
export function DialogDescription(componentProps: DialogDescription.Props): JSX.Element {
  const store = useDialogRootContext();

  const setDescriptionId = useStoreIdSetter(store, 'descriptionElementId');
  const id = useRegisteredLabelId(componentProps as { id?: string }, setDescriptionId);

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const element = (
      <p
        id={id()}
        class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
        style={resolveStyle(componentProps.style as any, EMPTY_OBJECT)}
        ref={useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, undefined) ?? undefined}
      >
        {componentProps.children}
      </p>
    ) as HTMLElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id');
  return useRenderElement('p', componentProps, {
    props: [
      {
        get id() {
          return id();
        },
      },
      elementProps,
    ],
  });
}

const DIRECT_PROPS = createDirectProps(['render', 'class', 'style', 'id', 'ref', 'children'], []);

export interface DialogDescriptionProps extends BaseUIComponentProps<'p', DialogDescriptionState> {}

export interface DialogDescriptionState {}

export namespace DialogDescription {
  export type Props = DialogDescriptionProps;
  export type State = DialogDescriptionState;
}
