// Port of packages/react/src/progress/indicator/ProgressIndicator.tsx
// Solid: the style object is a getter (kebab-case properties, explicit units).
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { mergeProps } from '../../merge-props';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useRenderElement } from '../../internals/useRenderElement';
import type { ProgressRootState } from '../root/ProgressRoot';
import { useProgressRootContext } from '../root/ProgressRootContext';
import { progressStateAttributesMapping } from '../root/stateAttributesMapping';
import type { BaseUIComponentProps } from '../../internals/types';

/**
 * Visualizes the completion status of the task.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Progress](https://base-ui.com/react/components/progress)
 */
export function ProgressIndicator(componentProps: ProgressIndicator.Props): JSX.Element {
  const context = useProgressRootContext();

  const indicatorStyle = (): JSX.CSSProperties => {
    const percentageValue = context.percentageValue;
    return percentageValue == null
      ? {}
      : {
          'inset-inline-start': '0',
          height: 'inherit',
          width: `${percentageValue}%`,
        };
  };

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, INDICATOR_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const { state } = context;
    const ref = useMergedRefs<HTMLDivElement>(untrack(() => componentProps.ref) as any, undefined);
    const status = () => state.status;
    const style = () => {
      const userStyle = resolveStyle(componentProps.style as any, state);
      // The user's style is merged over the indicator's, as `mergeProps` does.
      return userStyle == null
        ? indicatorStyle()
        : mergeProps<{ style: any }>({ style: indicatorStyle() }, { style: userStyle }).style;
    };
    const element = (
      <div
        data-progressing={status() === 'progressing' ? '' : undefined}
        data-complete={status() === 'complete' ? '' : undefined}
        data-indeterminate={status() === 'indeterminate' ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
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

  const element = useRenderElement('div', componentProps, {
    state: context.state,
    props: [
      {
        get style() {
          return indicatorStyle();
        },
      },
      elementProps,
    ],
    stateAttributesMapping: progressStateAttributesMapping,
  });

  return element;
}

const INDICATOR_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['data-progressing', 'data-complete', 'data-indeterminate'],
);

export interface ProgressIndicatorState extends ProgressRootState {}

export interface ProgressIndicatorProps extends BaseUIComponentProps<
  'div',
  ProgressIndicatorState
> {}

export namespace ProgressIndicator {
  export type State = ProgressIndicatorState;
  export type Props = ProgressIndicatorProps;
}
