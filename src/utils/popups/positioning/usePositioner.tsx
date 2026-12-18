// Port of packages/react/src/utils/popups/positioning/usePositioner.tsx
//
// Solid: runs once. `state` is a getter object, and the options are read lazily (pass getters for
// `styles`, `transitionStatus`, `hidden` and `inert`). `React.CSSProperties` becomes
// `JSX.CSSProperties` (kebab-case names).
import type { JSX } from '@solidjs/web';
import { createLiveProps } from '../../../base-utils/createLiveProps';
import { popupStateMapping } from '../popupStateMapping';
import { useRenderElement } from '../../../internals/useRenderElement';
import type { UseRenderElementComponentProps } from '../../../internals/useRenderElement';
import { getDisabledMountTransitionStyles } from '../../../internals/getDisabledMountTransitionStyles';
import type { TransitionStatus } from '../../../internals/useTransitionStatus';

type Ref<T> = ((instance: T) => void) | { current: T | null } | null | undefined;

interface UsePositionerOptions {
  styles: JSX.CSSProperties;
  transitionStatus: TransitionStatus;
  props?: Record<string, any> | undefined;
  refs?: Ref<HTMLDivElement> | (Ref<HTMLDivElement> | undefined)[] | undefined;
  hidden?: boolean | undefined;
  inert?: boolean | undefined;
}

/**
 * Renders the shared outer Positioner element used by popup components.
 * Applies the common role, hidden state, transition styles, state attributes, and optional inert styling.
 */
export function usePositioner<State extends Record<string, any>>(
  componentProps: UseRenderElementComponentProps<State>,
  state: State,
  options: UsePositionerOptions,
): JSX.Element {
  const style = (): JSX.CSSProperties => {
    const value: JSX.CSSProperties = { ...options.styles };

    if (options.inert ?? false) {
      value['pointer-events'] = 'none';
    }

    return value;
  };

  return useRenderElement('div', componentProps, {
    state,
    ref: options.refs as Ref<HTMLDivElement>[],
    props: [
      {
        role: 'presentation',
        get hidden() {
          return options.hidden;
        },
        get style() {
          return style();
        },
      },
      createLiveProps(() => getDisabledMountTransitionStyles(options.transitionStatus)),
      options.props,
    ],
    stateAttributesMapping: popupStateMapping,
  });
}
