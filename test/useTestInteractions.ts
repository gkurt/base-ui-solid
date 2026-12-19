// Port of packages/react/test/useTestInteractions.ts
//
// Solid: upstream merges the props eagerly on every render. Here each getter returns one live
// props object (`mergePropsN` over live views of each interaction's props), so a getter is called
// once, when the element is rendered. Handlers follow `mergeProps` order (rightmost first); the
// tests here don't depend on it. Upstream's `useCallback`/`useMemo` memoization has no
// counterpart: the hook runs once, so its getters are stable by construction.
import { createLiveProps } from "../src/base-utils/createLiveProps";
import { mergePropsN } from "../src/merge-props/mergeProps";
import { FOCUSABLE_ATTRIBUTE } from "../src/utils/popups/constants";
import type { ElementProps } from "../src/utils/popups/types";

const ACTIVE_KEY = "active";
const SELECTED_KEY = "selected";

export type ExtendedUserProps = {
  [ACTIVE_KEY]?: boolean | undefined;
  [SELECTED_KEY]?: boolean | undefined;
};

// Solid: a plain record is accepted too, since Solid's DOM types reject boolean `aria-*` values.
type ItemProps = NonNullable<ElementProps["item"]> | Record<string, unknown>;

export type TestElementProps = Omit<ElementProps, "item"> & {
  item?: ItemProps | ((props: ExtendedUserProps) => ItemProps) | undefined;
};

type PropsKey = "reference" | "floating" | "trigger";

export function useTestInteractions(
  propsList: Array<TestElementProps | void> = [],
) {
  const views = (key: PropsKey) =>
    propsList.map((props) =>
      createLiveProps(() => (props?.[key] ?? {}) as object),
    );

  const reference = views("reference");
  const floating = views("floating");
  const trigger = views("trigger");

  const merge = (
    base: Record<string, unknown> | undefined,
    list: object[],
    userProps?: Record<string, unknown>,
  ) => mergePropsN<Record<string, any>>([base, ...list, userProps]);

  // Item props may be a function of the user's `active`/`selected`, which never reach the output.
  const withoutItemState = (props: Record<string, any> | null | undefined) => {
    if (!props) {
      return undefined;
    }
    const { [ACTIVE_KEY]: active, [SELECTED_KEY]: selected, ...rest } = props;
    return rest;
  };

  return {
    getReferenceProps: (userProps?: Record<string, unknown>) =>
      merge(undefined, reference, userProps),
    getFloatingProps: (userProps?: Record<string, unknown>) =>
      merge({ tabindex: -1, [FOCUSABLE_ATTRIBUTE]: "" }, floating, userProps),
    getItemProps: (userProps?: Record<string, unknown> & ExtendedUserProps) =>
      mergePropsN<Record<string, any>>([
        ...propsList.map((props) => {
          const propsOrGetProps = props?.item;
          return withoutItemState(
            typeof propsOrGetProps === "function"
              ? userProps
                ? propsOrGetProps(userProps)
                : null
              : propsOrGetProps,
          );
        }),
        withoutItemState(userProps),
      ]),
    getTriggerProps: (userProps?: Record<string, unknown>) =>
      merge(undefined, trigger, userProps),
  };
}
