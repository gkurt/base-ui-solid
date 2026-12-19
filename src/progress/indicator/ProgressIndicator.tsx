// Port of packages/react/src/progress/indicator/ProgressIndicator.tsx
// Solid: the style object is a getter (kebab-case properties, explicit units).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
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
  const elementProps = omit(componentProps, 'render', 'class', 'style');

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

export interface ProgressIndicatorState extends ProgressRootState {}

export interface ProgressIndicatorProps extends BaseUIComponentProps<
  'div',
  ProgressIndicatorState
> {}

export namespace ProgressIndicator {
  export type State = ProgressIndicatorState;
  export type Props = ProgressIndicatorProps;
}
