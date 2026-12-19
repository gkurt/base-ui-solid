// Port of packages/react/src/meter/value/MeterValue.tsx
// Solid: the children are a reactive expression (merged `children` resolve untracked).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps } from '../../internals/types';
import { useMeterRootContext } from '../root/MeterRootContext';
import type { MeterRootState } from '../root/MeterRoot';
import { useRenderElement } from '../../internals/useRenderElement';
import { formatRangeValue } from '../../utils/formatRangeValue';
import { useFormatLocale } from '../../utils/useFormatLocale';

/**
 * A text element displaying the current value.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Meter](https://base-ui.com/react/components/meter)
 */
export function MeterValue(componentProps: MeterValue.Props): JSX.Element {
  const elementProps = omit(componentProps, 'class', 'render', 'children', 'style');

  const context = useMeterRootContext();
  // Resolved here rather than in Root, since this part can hydrate later, e.g. inside Suspense.
  const formatLocale = () => useFormatLocale(context.locale);
  const formattedValue = () =>
    formatRangeValue(context.clampedValue, context.percentageValue, formatLocale(), context.format);

  const renderChildren = () => {
    const children = componentProps.children;
    return typeof children === 'function'
      ? children(formattedValue(), context.value)
      : formattedValue();
  };

  return useRenderElement('span', componentProps, {
    props: [
      {
        'aria-hidden': 'true',
        children: <>{renderChildren()}</>,
      },
      elementProps,
    ],
  });
}

export interface MeterValueState extends MeterRootState {}

export interface MeterValueProps extends Omit<
  BaseUIComponentProps<'span', MeterValueState>,
  'children'
> {
  children?: null | ((formattedValue: string, value: number) => JSX.Element) | undefined;
}

export namespace MeterValue {
  export type State = MeterValueState;
  export type Props = MeterValueProps;
}
