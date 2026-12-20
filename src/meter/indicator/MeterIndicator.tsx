// Port of packages/react/src/meter/indicator/MeterIndicator.tsx
// Solid: the style object is a getter (kebab-case properties, explicit units).
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { mergeProps } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { BaseUIComponentProps } from '../../internals/types';
import type { MeterRootState } from '../root/MeterRoot';
import { useMeterRootContext } from '../root/MeterRootContext';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * Visualizes the position of the value along the range.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Meter](https://base-ui.com/react/components/meter)
 */
export function MeterIndicator(componentProps: MeterIndicator.Props): JSX.Element {
  const context = useMeterRootContext();

  const indicatorStyle = (): JSX.CSSProperties => ({
    'inset-inline-start': '0',
    height: 'inherit',
    width: `${context.percentageValue}%`,
  });

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, INDICATOR_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, undefined);
    const style = () => {
      const userStyle = resolveStyle(componentProps.style as any, EMPTY_OBJECT);
      // The user's style is merged over the indicator's, as `mergeProps` does.
      return userStyle == null
        ? indicatorStyle()
        : mergeProps<{ style: any }>({ style: indicatorStyle() }, { style: userStyle }).style;
    };
    const element = (
      <div
        class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
        style={style()}
        ref={ref ?? undefined}
      >
        {componentProps.children}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, INDICATOR_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');

  return useRenderElement('div', componentProps, {
    props: [
      {
        get style(): JSX.CSSProperties {
          return indicatorStyle();
        },
      },
      elementProps,
    ],
  });
}

const INDICATOR_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  [],
);

export interface MeterIndicatorState extends MeterRootState {}

export interface MeterIndicatorProps extends BaseUIComponentProps<'div', MeterIndicatorState> {}

export namespace MeterIndicator {
  export type State = MeterIndicatorState;
  export type Props = MeterIndicatorProps;
}
