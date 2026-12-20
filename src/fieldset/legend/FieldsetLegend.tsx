// Port of packages/react/src/fieldset/legend/FieldsetLegend.tsx
// Solid: the id is an accessor and the state a getter object; `ref` is a prop.
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFieldsetRootContext } from '../root/FieldsetRootContext';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';

/**
 * An accessible label that is automatically associated with the fieldset.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Fieldset](https://base-ui.com/react/components/fieldset)
 */
export function FieldsetLegend(componentProps: FieldsetLegend.Props): JSX.Element {
  const fieldsetRootContext = useFieldsetRootContext();
  const { setLegendId } = fieldsetRootContext;

  const id = useRegisteredLabelId(componentProps, setLegendId);

  const state: FieldsetLegendState = {
    get disabled() {
      return fieldsetRootContext.disabled;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, LEGEND_DIRECT_PROPS);
  if (
    otherKeys === undefined ||
    !isStatic(componentProps, 'render') ||
    untrack(() => componentProps.render) !== undefined
  ) {
    const elementProps = omit(componentProps, 'render', 'class', 'style', 'id');

    return useRenderElement('div', componentProps, {
      state,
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

  const ref = useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, undefined);
  const element = (
    <div
      id={id()}
      data-disabled={state.disabled ? '' : undefined}
      class={resolveClassName(componentProps.class as any, state)}
      style={resolveStyle(componentProps.style as any, state)}
      ref={ref ?? undefined}
    >
      {componentProps.children}
    </div>
  ) as HTMLDivElement;
  spreadOtherProps(element, componentProps, otherKeys, LEGEND_DIRECT_PROPS);
  return element;
}

const LEGEND_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'id', 'ref', 'children'],
  ['data-disabled'],
);

export interface FieldsetLegendState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
}

export interface FieldsetLegendProps extends BaseUIComponentProps<'div', FieldsetLegendState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
}

export namespace FieldsetLegend {
  export type State = FieldsetLegendState;
  export type Props = FieldsetLegendProps;
}
