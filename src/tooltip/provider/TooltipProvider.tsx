// Port of packages/react/src/tooltip/provider/TooltipProvider.tsx
// Solid: the group is created once, at setup. `useOnMount`'s cleanup becomes `onSettled`'s, and the
// layout effect that copies the props becomes a two-phase effect on them.
import { createEffect, onSettled, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Timeout } from '../../base-utils/useTimeout';
import { scheduleTooltipDelayGroupReset, TooltipProviderContext } from './TooltipProviderContext';
import type { TooltipDelayGroup } from './TooltipProviderContext';

/**
 * Provides a shared delay for multiple tooltips. The grouping logic ensures that
 * once a tooltip becomes visible, the adjacent tooltips will be shown instantly.
 *
 * Documentation: [Base UI Tooltip](https://base-ui.com/react/components/tooltip)
 */
export function TooltipProvider(props: TooltipProvider.Props): JSX.Element {
  const timeout = () => props.timeout ?? 400;

  const group: TooltipDelayGroup = untrack(() => ({
    delay: props.delay,
    closeDelay: props.closeDelay,
    timeout: timeout(),
    timer: new Timeout(),
    current: null,
  }));

  onSettled(() => () => {
    // Activity preserves the group when it disconnects effects. Release the session with its timer.
    group.timer.clear();
    group.current = null;
  });

  // Triggers read these when the pointer enters or leaves, so updating them doesn't re-render.
  createEffect(
    () => [props.delay, props.closeDelay, timeout()] as const,
    ([delay, closeDelay, timeoutValue]) => {
      group.delay = delay;
      group.closeDelay = closeDelay;

      if (group.timeout !== timeoutValue) {
        group.timeout = timeoutValue;
        if (group.timer.isStarted()) {
          scheduleTooltipDelayGroupReset(group);
        }
      }
    },
  );

  return <TooltipProviderContext value={group}>{props.children}</TooltipProviderContext>;
}

export interface TooltipProviderState {}

export interface TooltipProviderProps {
  children?: JSX.Element;
  /**
   * How long to wait before opening the tooltip on hover. Specified in milliseconds.
   */
  delay?: number | undefined;
  /**
   * How long to wait before closing a tooltip. Specified in milliseconds.
   */
  closeDelay?: number | undefined;
  /**
   * Another tooltip will open instantly if the previous tooltip
   * is closed within this timeout. Specified in milliseconds.
   * @default 400
   */
  timeout?: number | undefined;
}

export namespace TooltipProvider {
  export type State = TooltipProviderState;
  export type Props = TooltipProviderProps;
}
