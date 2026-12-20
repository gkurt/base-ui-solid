// Port of packages/react/src/progress/label/ProgressLabel.tsx
// Solid-only: without a `render` prop the element binds its attributes directly in JSX and
// spreads only the user's other props (`utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useRenderElement } from '../../internals/useRenderElement';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useProgressRootContext } from '../root/ProgressRootContext';
import { progressStateAttributesMapping } from '../root/stateAttributesMapping';
import type { ProgressRootState } from '../root/ProgressRoot';
import type { BaseUIComponentProps } from '../../internals/types';

/**
 * An accessible label for the progress bar.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Progress](https://base-ui.com/react/components/progress)
 */
export function ProgressLabel(componentProps: ProgressLabel.Props): JSX.Element {
  const { setLabelId, state } = useProgressRootContext();

  const id = useRegisteredLabelId(componentProps as { id?: string }, setLabelId);

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, LABEL_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLSpanElement>(untrack(() => componentProps.ref) as any, undefined);
    const status = () => state.status;
    const element = (
      <span
        id={id()}
        role="presentation"
        data-progressing={status() === 'progressing' ? '' : undefined}
        data-complete={status() === 'complete' ? '' : undefined}
        data-indeterminate={status() === 'indeterminate' ? '' : undefined}
        class={resolveClassName(componentProps.class as any, state)}
        style={resolveStyle(componentProps.style as any, state)}
        ref={ref ?? undefined}
      >
        {componentProps.children}
      </span>
    ) as HTMLSpanElement;
    spreadOtherProps(element, componentProps, otherKeys, LABEL_DIRECT_PROPS);
    return element;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style', 'id');

  const element = useRenderElement('span', componentProps, {
    state,
    props: [
      {
        get id() {
          return id();
        },
        role: 'presentation',
      },
      elementProps,
    ],
    stateAttributesMapping: progressStateAttributesMapping,
  });

  return element;
}

const LABEL_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'id', 'ref', 'children'],
  ['role', 'data-progressing', 'data-complete', 'data-indeterminate'],
);

export interface ProgressLabelState extends ProgressRootState {}

export interface ProgressLabelProps extends BaseUIComponentProps<'span', ProgressLabelState> {}

export namespace ProgressLabel {
  export type State = ProgressLabelState;
  export type Props = ProgressLabelProps;
}
