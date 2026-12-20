// Port of packages/react/src/progress/value/ProgressValue.tsx
// Solid: the children are a reactive expression (merged `children` resolve untracked).
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import { formatRangeValue } from '../../utils/formatRangeValue';
import { useFormatLocale } from '../../utils/useFormatLocale';
import { useProgressRootContext } from '../root/ProgressRootContext';
import type { ProgressRootState } from '../root/ProgressRoot';
import { progressStateAttributesMapping } from '../root/stateAttributesMapping';
/**
 * A text element displaying the current value.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Progress](https://base-ui.com/react/components/progress)
 */
export function ProgressValue(componentProps: ProgressValue.Props): JSX.Element {
  const context = useProgressRootContext();
  const { state } = context;
  // Resolved here rather than in Root, since this part can hydrate later, e.g. inside Suspense.
  const formatLocale = () => useFormatLocale(context.locale);
  const formattedValue = () =>
    formatRangeValue(context.clampedValue, context.percentageValue, formatLocale(), context.format);

  // Follow `status` rather than re-deriving it: a non-finite `value` is also indeterminate, and
  // has no formatted text to show.
  const indeterminate = () => state.status === 'indeterminate';
  const formattedValueArg = () => (indeterminate() ? 'indeterminate' : formattedValue());
  const formattedValueDisplay = () => (indeterminate() ? null : formattedValue());

  const renderChildren = () => {
    const children = componentProps.children;
    return typeof children === 'function'
      ? children(formattedValueArg(), context.value)
      : formattedValueDisplay();
  };

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, VALUE_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLSpanElement>(untrack(() => componentProps.ref) as any, undefined);
    const status = () => state.status;
    const element = (
      <span
        aria-hidden="true"
        data-progressing={status() === 'progressing' ? '' : undefined}
        data-complete={status() === 'complete' ? '' : undefined}
        data-indeterminate={status() === 'indeterminate' ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={ref ?? undefined}
      >
        {renderChildren()}
      </span>
    ) as HTMLSpanElement;
    spreadOtherProps(element, componentProps, otherKeys, VALUE_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'class', 'render', 'children', 'style');

  const element = useRenderElement('span', componentProps, {
    state,
    props: [
      {
        'aria-hidden': 'true',
        // Solid: merged `children` resolve untracked, so the content is a reactive expression.
        children: <>{renderChildren()}</>,
      },
      elementProps,
    ],
    stateAttributesMapping: progressStateAttributesMapping,
  });

  return element;
}

const VALUE_DIRECT_PROPS = createDirectProps(
  ['class', 'render', 'children', 'style', 'ref'],
  ['aria-hidden', 'data-progressing', 'data-complete', 'data-indeterminate'],
);

export interface ProgressValueState extends ProgressRootState {}

export interface ProgressValueProps extends Omit<
  BaseUIComponentProps<'span', ProgressValueState>,
  'children'
> {
  children?:
    null | ((formattedValue: string | null, value: number | null) => JSX.Element) | undefined;
}

export namespace ProgressValue {
  export type State = ProgressValueState;
  export type Props = ProgressValueProps;
}
