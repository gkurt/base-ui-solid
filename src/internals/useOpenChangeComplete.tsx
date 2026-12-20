// Port of packages/react/src/internals/useOpenChangeComplete.tsx
// Solid: `parameters` fields are read lazily (pass getters); `onComplete` is read when it runs.
import { createEffect, type Accessor } from 'solid-js';
import { useAnimationsFinished } from './useAnimationsFinished';
import { abortQuietly } from './abortQuietly';

/**
 * Calls the provided function when the CSS open/close animation or transition completes.
 */
export function useOpenChangeComplete(parameters: UseOpenChangeCompleteParameters) {
  const onComplete = () => parameters.onComplete();
  const runOnceAnimationsFinish = useAnimationsFinished(
    parameters.ref,
    () => parameters.open,
    () => parameters.batch,
  );

  createEffect(
    () => [parameters.enabled ?? true, parameters.open, parameters.restartKey] as const,
    ([enabled]) => {
      if (!enabled) {
        return undefined;
      }

      const abortController = new AbortController();

      runOnceAnimationsFinish(onComplete, abortController.signal);

      return () => {
        abortQuietly(abortController);
      };
    },
  );
}

export interface UseOpenChangeCompleteParameters {
  /**
   * Whether the hook is enabled.
   * @default true
   */
  enabled?: boolean | undefined;
  /**
   * Whether the element is open.
   */
  open?: boolean | undefined;
  /**
   * Ref to the element being closed.
   * Solid: may also be an accessor of the element.
   */
  ref: { current: Element | null | undefined } | Accessor<Element | null | undefined>;
  /**
   * Whether completions ready in the same microtask may be coalesced into a single commit.
   * Only safe when `onComplete` doesn't read state that another completion can change.
   * @default false
   */
  batch?: boolean | undefined;
  /**
   * Restarts the wait when it changes, such as when the element attaches after the wait started.
   */
  restartKey?: unknown;
  /**
   * Function to call when the animation completes (or there is no animation).
   */
  onComplete: () => void;
}

export interface UseOpenChangeCompleteState {}
