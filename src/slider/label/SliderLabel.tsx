// Port of packages/react/src/slider/label/SliderLabel.tsx
// Solid: the `id` prop is omitted from the element props instead of deleted from them.
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { makeEventPreventable } from '../../merge-props';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { isHTMLElement } from '@floating-ui/utils/dom';
import {
  focusElementWithVisible,
  getControlById,
  useLabel,
} from '../../internals/labelable-provider/useLabel';
import type { BaseUIComponentProps, BaseUIEvent } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import type { SliderRoot } from '../root/SliderRoot';
import { useSliderRootContext } from '../root/SliderRootContext';
import { sliderStateAttributesMapping } from '../root/stateAttributesMapping';

/**
 * An accessible label that is automatically associated with the slider thumbs.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderLabel(componentProps: SliderLabel.Props): JSX.Element {
  const context = useSliderRootContext();
  const { state, setLabelId, controlRef } = context;

  function focusControl(event: MouseEvent, controlId: string | undefined) {
    if (controlId) {
      const controlElement = getControlById(event.currentTarget as Element, controlId);
      if (isHTMLElement(controlElement)) {
        focusElementWithVisible(controlElement);
        return;
      }
    }

    const fallbackInputs = controlRef.current?.querySelectorAll('input[type="range"]');
    const fallbackInput = fallbackInputs?.length === 1 ? fallbackInputs[0] : null;
    if (isHTMLElement(fallbackInput)) {
      focusElementWithVisible(fallbackInput);
    }
  }

  const labelProps = useLabel({
    get id() {
      return context.rootLabelId;
    },
    get render() {
      return componentProps.render;
    },
    setLabelId,
    focusControl,
  });

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, undefined);
    const valid = () => state.valid;
    // The user's handlers run first and can skip the label's with `preventBaseUIHandler()`, as
    // `mergeProps` chains them.
    const chained =
      <K extends 'onClick' | 'onPointerDown'>(key: K) =>
      (event: BaseUIEvent<any>) => {
        makeEventPreventable(event);
        (componentProps as Record<string, any>)[key]?.(event);
        if (!event.baseUIHandlerPrevented) {
          (labelProps[key] as (event: any) => void)(event);
        }
      };
    const element = (
      <div
        id={labelProps.id}
        data-disabled={state.disabled ? '' : undefined}
        data-touched={state.touched ? '' : undefined}
        data-dirty={state.dirty ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-filled={state.filled ? '' : undefined}
        data-focused={state.focused ? '' : undefined}
        data-dragging={state.dragging ? '' : undefined}
        data-orientation={state.orientation}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={ref ?? undefined}
        onClick={chained('onClick')}
        onPointerDown={chained('onPointerDown')}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  // Keep label id derived from the root and ignore runtime `id` overrides from untyped consumers.
  const elementProps = omit(
    componentProps as SliderLabel.Props & { id?: string | undefined },
    'render',
    'class',
    'style',
    'id',
  );

  return useRenderElement('div', componentProps, {
    state,
    props: [labelProps, elementProps],
    stateAttributesMapping: sliderStateAttributesMapping,
  });
}

const DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'id', 'ref', 'children', 'onClick', 'onPointerDown'],
  [
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
    'data-dragging',
    'data-orientation',
  ],
);

export type SliderLabelState = SliderRoot.State;

export interface SliderLabelProps extends Omit<
  BaseUIComponentProps<'div', SliderLabel.State>,
  'id'
> {}

export namespace SliderLabel {
  export type State = SliderLabelState;
  export type Props = SliderLabelProps;
}
