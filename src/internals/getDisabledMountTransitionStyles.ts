// Port of packages/react/src/internals/getDisabledMountTransitionStyles.ts
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../base-utils/empty';
import { DISABLED_TRANSITIONS_STYLE } from './constants';
import type { TransitionStatus } from './useTransitionStatus';

export function getDisabledMountTransitionStyles(transitionStatus: TransitionStatus): {
  style?: JSX.CSSProperties | undefined;
} {
  return transitionStatus === 'starting' ? DISABLED_TRANSITIONS_STYLE : EMPTY_OBJECT;
}
