// Port of packages/react/test/useTestInteractions.ts (reduced to what the interaction tests here use)
//
// Solid: upstream merges the props eagerly on every render. Here each getter returns one live
// props object (`mergePropsN` over live views of each interaction's props), so a getter is called
// once, when the element is rendered. Handlers follow `mergeProps` order (rightmost first); the
// tests here don't depend on it.
import { createLiveProps } from '../src/base-utils/createLiveProps';
import { mergePropsN } from '../src/merge-props/mergeProps';
import { FOCUSABLE_ATTRIBUTE } from '../src/utils/popups/constants';
import type { ElementProps } from '../src/utils/popups/types';

type PropsKey = 'reference' | 'floating' | 'trigger';

export function useTestInteractions(propsList: Array<ElementProps | void> = []) {
  const views = (key: PropsKey) =>
    propsList.map((props) => createLiveProps(() => (props?.[key] ?? {}) as object));

  const reference = views('reference');
  const floating = views('floating');
  const trigger = views('trigger');

  const merge = (
    base: Record<string, unknown> | undefined,
    list: object[],
    userProps?: Record<string, unknown>,
  ) => mergePropsN<Record<string, any>>([base, ...list, userProps]);

  return {
    getReferenceProps: (userProps?: Record<string, unknown>) =>
      merge(undefined, reference, userProps),
    getFloatingProps: (userProps?: Record<string, unknown>) =>
      merge({ tabindex: -1, [FOCUSABLE_ATTRIBUTE]: '' }, floating, userProps),
    getTriggerProps: (userProps?: Record<string, unknown>) => merge(undefined, trigger, userProps),
  };
}
