// Port of packages/react/src/utils/popups/InternalBackdrop.tsx
//
// Solid: a plain component (`ref` is a prop, spread with the other props); styles use kebab-case
// names and the clip path follows `cutout`.
import { omit } from 'solid-js';
import type { HTMLProps } from '../../internals/types';

/**
 * @internal
 */
export function InternalBackdrop(props: InternalBackdrop.Props) {
  const otherProps = omit(props, 'cutout');

  const clipPath = () => {
    const cutout = props.cutout;
    if (!cutout) {
      return undefined;
    }
    const rect = cutout.getBoundingClientRect();
    return `polygon(0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,${rect.left}px ${rect.top}px,${rect.left}px ${rect.bottom}px,${rect.right}px ${rect.bottom}px,${rect.right}px ${rect.top}px,${rect.left}px ${rect.top}px)`;
  };

  return (
    <div
      role="presentation"
      // Ensures Floating UI's outside press detection runs, as it considers
      // it an element that existed when the popup rendered.
      data-base-ui-inert=""
      {...otherProps}
      style={{
        position: 'fixed',
        inset: '0',
        'user-select': 'none',
        '-webkit-user-select': 'none',
        'clip-path': clipPath(),
      }}
    />
  );
}

export interface InternalBackdropState {}

export interface InternalBackdropProps extends HTMLProps<HTMLDivElement> {
  /**
   * The element to cut out of the backdrop.
   * This is useful for allowing certain elements to be interactive while the backdrop is present.
   */
  cutout?: Element | null | undefined;
}

export namespace InternalBackdrop {
  export type State = InternalBackdropState;
  export type Props = InternalBackdropProps;
}
