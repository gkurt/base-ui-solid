// Port of packages/react/src/accordion/root/AccordionRoot.tsx
// Solid: props are read lazily (getters); the component's `ref` stays in the element props. The
// state and context value are static objects with getters. The element is rendered as the
// list's child so its children resolve the contexts (PORTING.md).
// Solid-only: without a `render` prop the element is rendered with its state attributes bound
// directly and the user's other props spread separately (see `utils/directProps.ts`).
import { createEffect, isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useControlled } from '../../base-utils/useControlled';
import { warn } from '../../base-utils/warn';
import { EMPTY_ARRAY } from '../../base-utils/empty';
import type { BaseUIComponentProps, Orientation } from '../../internals/types';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import { AccordionRootContext } from './AccordionRootContext';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import type { REASONS } from '../../internals/reasons';

const rootStateAttributesMapping = {
  value: () => null,
};

/**
 * Groups all parts of the accordion.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Accordion](https://base-ui.com/react/components/accordion)
 */
export function AccordionRoot<Value = any>(componentProps: AccordionRoot.Props<Value>) {
  const disabled = () => componentProps.disabled ?? false;
  const orientation = () => componentProps.orientation ?? 'vertical';

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => [componentProps.hiddenUntilFound, componentProps.keepMounted] as const,
      ([hiddenUntilFoundProp, keepMountedProp]) => {
        if (hiddenUntilFoundProp && keepMountedProp === false) {
          warn(
            'The `keepMounted={false}` prop on `Accordion.Root` is ignored when `hiddenUntilFound` is enabled, since panels must remain mounted while closed.',
          );
        }
      },
    );
  }

  const accordionItemRefs = { current: [] as (HTMLElement | null)[] };

  const [value, setValue] = useControlled<AccordionRoot.Value<Value>>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue) ?? EMPTY_ARRAY,
    name: 'Accordion',
    state: 'value',
  });

  const handleValueChange = (
    newValue: AccordionRoot.Value<Value>[number],
    nextOpen: boolean,
    details: AccordionRoot.ChangeEventDetails,
  ) => {
    // Solid: read like an event handler (untracked).
    const currentValue = untrack(value);
    let nextValue: AccordionRoot.Value<Value>;
    if (!untrack(() => componentProps.multiple ?? false)) {
      nextValue = currentValue[0] === newValue ? [] : [newValue];
    } else if (nextOpen) {
      // Not `concat`: an item value can itself be an array, which `concat` would flatten.
      nextValue = [...currentValue, newValue];
    } else {
      nextValue = currentValue.filter((v) => v !== newValue);
    }

    componentProps.onValueChange?.(nextValue, details);
    if (details.isCanceled) {
      return;
    }
    setValue(nextValue);
  };

  const state: AccordionRoot.State<Value> = {
    get value() {
      return value();
    },
    get disabled() {
      return disabled();
    },
    get orientation() {
      return orientation();
    },
  };

  const contextValue: AccordionRootContext<Value> = {
    get disabled() {
      return disabled();
    },
    handleValueChange,
    get hiddenUntilFound() {
      return componentProps.hiddenUntilFound ?? false;
    },
    get keepMounted() {
      return componentProps.keepMounted ?? false;
    },
    state,
    get value() {
      return value();
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  // Solid: called from the list's children, see the header.
  const renderElement = () =>
    untrack(() => {
      if (directPath) {
        const element = (
          <div
            data-disabled={disabled() ? '' : undefined}
            data-orientation={orientation()}
            class={resolveClassName(componentProps.class as any, state)}
            style={resolveStyle(componentProps.style as any, state)}
            ref={useMergedRefs<HTMLElement>(componentProps.ref as any, undefined) ?? undefined}
          >
            {componentProps.children}
          </div>
        ) as HTMLElement;
        spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
        return element;
      }
      return useRenderElement('div', componentProps, {
        state,
        props: omit(
          componentProps,
          'render',
          'class',
          'disabled',
          'hiddenUntilFound',
          'keepMounted',
          'loopFocus',
          'onValueChange',
          'multiple',
          'orientation',
          'value',
          'defaultValue',
          'style',
        ),
        stateAttributesMapping: rootStateAttributesMapping,
      });
    });

  return (
    <AccordionRootContext value={contextValue}>
      <CompositeList elementsRef={accordionItemRefs}>{renderElement()}</CompositeList>
    </AccordionRootContext>
  );
}

const DIRECT_PROPS = createDirectProps(
  [
    'render',
    'class',
    'disabled',
    'hiddenUntilFound',
    'keepMounted',
    'loopFocus',
    'onValueChange',
    'multiple',
    'orientation',
    'value',
    'defaultValue',
    'style',
    'ref',
    'children',
  ],
  ['data-disabled', 'data-orientation'],
);

export type AccordionValue<Value = any> = Value[];

export interface AccordionRootState<Value = any> {
  /**
   * The current value.
   * Treat it as read-only: it may be a shared frozen array when no value is set.
   */
  value: AccordionValue<Value>;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * The component orientation.
   *
   * Deprecated following the [APG guidance update](https://github.com/w3c/aria-practices/pull/3434)
   * to remove roving focus.
   *
   * This state no longer affects keyboard focus behavior.
   * @deprecated
   */
  orientation: Orientation;
}

export interface AccordionRootProps<Value = any> extends BaseUIComponentProps<
  'div',
  AccordionRoot.State<Value>
> {
  /**
   * The controlled value of the item(s) that should be expanded.
   *
   * To render an uncontrolled accordion, use the `defaultValue` prop instead.
   */
  value?: AccordionValue<Value> | undefined;
  /**
   * The uncontrolled value of the item(s) that should be initially expanded.
   *
   * To render a controlled accordion, use the `value` prop instead.
   */
  defaultValue?: AccordionValue<Value> | undefined;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Allows the browser's built-in page search to find and expand the panel contents.
   *
   * Overrides the `keepMounted` prop and uses `hidden="until-found"`
   * to hide the element without removing it from the DOM.
   * @default false
   */
  hiddenUntilFound?: boolean | undefined;
  /**
   * Whether to keep the element in the DOM while the panel is closed.
   * This prop is ignored when `hiddenUntilFound` is used.
   * @default false
   */
  keepMounted?: boolean | undefined;
  /**
   * Deprecated following the [APG guidance update](https://github.com/w3c/aria-practices/pull/3434)
   * to remove roving focus.
   *
   * This prop no longer affects keyboard focus behavior.
   * @deprecated
   */
  loopFocus?: boolean | undefined;
  /**
   * Event handler called when an accordion item is expanded or collapsed.
   * Provides the new value as an argument.
   */
  onValueChange?:
    | ((value: AccordionValue<Value>, eventDetails: AccordionRootChangeEventDetails) => void)
    | undefined;
  /**
   * Whether multiple items can be open at the same time.
   * @default false
   */
  multiple?: boolean | undefined;
  /**
   * Deprecated following the [APG guidance update](https://github.com/w3c/aria-practices/pull/3434)
   * to remove roving focus.
   *
   * This prop no longer affects keyboard focus behavior.
   * @default 'vertical'
   * @deprecated
   */
  orientation?: Orientation | undefined;
}

export type AccordionRootChangeEventReason = typeof REASONS.triggerPress | typeof REASONS.none;

export type AccordionRootChangeEventDetails =
  BaseUIChangeEventDetails<AccordionRoot.ChangeEventReason>;

export namespace AccordionRoot {
  export type Value<TValue = any> = AccordionValue<TValue>;
  export type State<TValue = any> = AccordionRootState<TValue>;
  export type Props<TValue = any> = AccordionRootProps<TValue>;
  export type ChangeEventReason = AccordionRootChangeEventReason;
  export type ChangeEventDetails = AccordionRootChangeEventDetails;
}
