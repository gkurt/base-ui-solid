// Port of packages/react/src/slider/value/SliderValue.tsx
// Solid: the children are a reactive expression (merged `children` resolve untracked); `htmlFor`
// is `for`.
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { createMemo, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { formatNumber } from '../../base-utils/formatNumber';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { useFormatLocale } from '../../utils/useFormatLocale';
import { useSliderRootContext } from '../root/SliderRootContext';
import { sliderStateAttributesMapping } from '../root/stateAttributesMapping';
import type { SliderRootState } from '../root/SliderRoot';

/**
 * Displays the current value of the slider as text.
 * Renders an `<output>` element.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderValue(componentProps: SliderValue.Props): JSX.Element {
  const context = useSliderRootContext();
  const { state } = context;
  // Resolved here rather than in Root, since this part can hydrate later, e.g. inside Suspense.
  const formatLocale = () => useFormatLocale(context.locale);

  const outputFor = () =>
    Array.from(context.thumbMap.values(), ({ inputId }) => inputId)
      .join(' ')
      .trim() || undefined;

  const formattedValues = createMemo(() =>
    state.values.map((v) => formatNumber(v, formatLocale(), context.format)),
  );

  const defaultDisplayValue = () => formattedValues().join(' – ');

  const renderChildren = () => {
    const children = componentProps.children;
    return typeof children === 'function'
      ? children(formattedValues(), state.values)
      : defaultDisplayValue();
  };

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, undefined);
    const valid = () => state.valid;
    const element = (
      <output
        // off by default because it will keep announcing when the slider is being dragged
        // and also when the value is changing (but not yet committed)
        aria-live={componentProps['aria-live'] ?? 'off'}
        for={outputFor()}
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
      >
        {renderChildren()}
      </output>
    ) as HTMLOutputElement;
    spreadOtherProps(element, componentProps, otherKeys, DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'aria-live', 'render', 'class', 'children', 'style');

  return useRenderElement('output', componentProps, {
    state,
    props: [
      {
        // off by default because it will keep announcing when the slider is being dragged
        // and also when the value is changing (but not yet committed)
        get 'aria-live'() {
          return componentProps['aria-live'] ?? 'off';
        },
        // Solid: merged `children` resolve untracked, so the content is a reactive expression.
        children: <>{renderChildren()}</>,
        get for() {
          return outputFor();
        },
      },
      elementProps,
    ],
    stateAttributesMapping: sliderStateAttributesMapping,
  });
}

const DIRECT_PROPS = createDirectProps(
  ['aria-live', 'render', 'class', 'children', 'style', 'ref'],
  [
    'for',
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

export interface SliderValueState extends SliderRootState {}

export interface SliderValueProps extends Omit<
  BaseUIComponentProps<'output', SliderValueState>,
  'children'
> {
  children?:
    | null
    | ((formattedValues: readonly string[], values: readonly number[]) => JSX.Element)
    | undefined;
}

export namespace SliderValue {
  export type State = SliderValueState;
  export type Props = SliderValueProps;
}
