// Port of packages/react/src/select/positioner/SelectPositioner.tsx
// Solid:
// - A plain function component; the component's `ref` stays in the element props.
// - `controlledAlignItemWithTrigger` follows the prop while unmounted through a writable derived
//   signal (upstream sets it during render).
// - `React.useImperativeHandle` on `alignItemWithTriggerActiveRef` becomes an effect that assigns
//   it.
// - The context value is a static object whose changing fields are getters, and the positioner
//   element is rendered inside the provider so its children resolve the context.
// - Solid never calls refs with `null`, so the positioner clears `positionerElement` in
//   `onCleanup`.
import { createEffect, createSignal, omit, onCleanup, onSettled, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_ARRAY } from '../../base-utils/empty';
import { inertValue } from '../../base-utils/inertValue';
import { useSelectRootContext, useSelectSelectionContext } from '../root/SelectRootContext';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import type { BaseUIComponentProps } from '../../internals/types';
import { useAnchorPositioning } from '../../internals/useAnchorPositioning';
import type {
  Align,
  Side,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import { SelectPositionerContext } from './SelectPositionerContext';
import { InternalBackdrop } from '../../utils/popups/InternalBackdrop';
import { DROPDOWN_COLLISION_AVOIDANCE } from '../../internals/constants';
import { clearStyles } from '../popup/utils';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import {
  compareItemEquality,
  findItemIndex,
  findSelectionIndex,
} from '../../internals/itemEquality';
import type { CompositeMetadata } from '../../internals/composite/list/CompositeList';
import type { SelectItemMetadata } from '../store';
import { usePositioner } from '../../utils/popups/positioning/usePositioner';
import { useAnchoredPopupScrollLock } from '../../utils/popups/useAnchoredPopupScrollLock';

const FIXED: JSX.CSSProperties = { position: 'fixed' };

type SetStateAction<T> = T | ((prev: T) => T);

/**
 * Positions the select popup.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectPositioner(componentProps: SelectPositioner.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'anchor',
    'class',
    'render',
    // `useAnchorPositioning` applies the same defaults to the undefined values; the names
    // remain listed to exclude the props from `elementProps`.
    'positionMethod',
    'side',
    'align',
    'sideOffset',
    'alignOffset',
    'collisionBoundary',
    'collisionPadding',
    'arrowPadding',
    'sticky',
    'disableAnchorTracking',
    'alignItemWithTrigger',
    'collisionAvoidance',
    'style',
  );

  const store = useSelectRootContext();
  const selection = useSelectSelectionContext();

  // A filterable popup holds an input above the list, so it never overlaps the trigger.
  const { filterable } = store.context;
  const alignItemWithTrigger = () => !filterable && (componentProps.alignItemWithTrigger ?? true);

  const open = store.useState('open');
  const mounted = store.useState('mounted');
  const modal = store.useState('modal');
  const openMethod = store.useState('openMethod');
  const instantType = store.useState('instantType');
  const positionerElement = store.useState('positionerElement');
  const triggerElement = store.useState('triggerElement');
  const transitionStatus = store.useState('transitionStatus');

  // Upstream's render-phase update: the prop is followed while the popup is unmounted.
  const adjustAlignItemWithTrigger = (isMounted: boolean, prop: boolean, prev: boolean) =>
    !isMounted && prev !== prop ? prop : prev;
  const [controlledAlignItemWithTrigger, setControlledAlignItemWithTriggerState] =
    createSignal<boolean>(
      (prev) =>
        adjustAlignItemWithTrigger(
          mounted(),
          alignItemWithTrigger(),
          prev ?? untrack(alignItemWithTrigger),
        ),
      { ownedWrite: true },
    );
  const setControlledAlignItemWithTrigger = (action: SetStateAction<boolean>) => {
    const previous = untrack(controlledAlignItemWithTrigger);
    const next = typeof action === 'function' ? action(previous) : action;
    setControlledAlignItemWithTriggerState(() =>
      adjustAlignItemWithTrigger(untrack(mounted), untrack(alignItemWithTrigger), next),
    );
  };
  const alignItemWithTriggerActive = () =>
    mounted() && controlledAlignItemWithTrigger() && openMethod() !== 'touch';

  // React.useImperativeHandle
  createEffect(alignItemWithTriggerActive, (active) => {
    store.context.alignItemWithTriggerActiveRef.current = active;
  });

  useAnchoredPopupScrollLock(
    () => (alignItemWithTriggerActive() || modal()) && open(),
    () => openMethod() === 'touch',
    positionerElement,
    triggerElement,
  );

  const positioning = useAnchorPositioning({
    get anchor() {
      return componentProps.anchor;
    },
    interactionStore: store,
    get positionMethod() {
      return componentProps.positionMethod;
    },
    get mounted() {
      return mounted();
    },
    get side() {
      return componentProps.side;
    },
    get sideOffset() {
      return componentProps.sideOffset;
    },
    get align() {
      return componentProps.align;
    },
    get alignOffset() {
      return componentProps.alignOffset;
    },
    get arrowPadding() {
      return componentProps.arrowPadding;
    },
    get collisionBoundary() {
      return componentProps.collisionBoundary;
    },
    get collisionPadding() {
      return componentProps.collisionPadding;
    },
    get sticky() {
      return componentProps.sticky;
    },
    get disableAnchorTracking() {
      return componentProps.disableAnchorTracking ?? alignItemWithTriggerActive();
    },
    get collisionAvoidance() {
      return componentProps.collisionAvoidance ?? DROPDOWN_COLLISION_AVOIDANCE;
    },
    keepMounted: true,
  });

  const renderedSide = () => (alignItemWithTriggerActive() ? 'none' : positioning.side);
  const positionerStyles = () =>
    alignItemWithTriggerActive() ? FIXED : positioning.positionerStyles;

  const state: SelectPositionerState = {
    get open() {
      return open();
    },
    get side() {
      return renderedSide();
    },
    get align() {
      return positioning.align;
    },
    get anchorHidden() {
      return positioning.anchorHidden;
    },
    get instant() {
      return instantType();
    },
  };

  createEffect(
    () => positioning.side,
    (side) => {
      store.set('popupSide', side);
    },
  );

  const setPositionerElement = store.useStateSetter('positionerElement');

  // Solid: refs are never called with `null` (see the file header).
  let element: HTMLDivElement | null = null;
  // Solid: the ref runs before the popup is inserted into the positioner. Publish the element once
  // mounted, so readers that look up the popup inside it (`getFloatingFocusElement` in
  // FloatingFocusManager) find it, as after React's commit.
  onSettled(() => {
    if (element) {
      setPositionerElement(element);
    }
  });
  onCleanup(() => {
    if (element && store.state.positionerElement === element) {
      setPositionerElement(null);
    }
    element = null;
  });

  const { valuesRef, itemTextRefsRef } = store.context;
  const setItemValues = store.useStateSetter('itemValues');
  const itemElementsRef: { current: Element[] } = { current: EMPTY_ARRAY as Element[] };

  const onMapChange = (map: ReadonlyMap<Element, CompositeMetadata<SelectItemMetadata>>) => {
    untrack(() => {
      const previousValues = store.state.itemValues;
      const previousElements = itemElementsRef.current;
      const elements = [...map.keys()];
      itemElementsRef.current = elements;
      // The list also republishes when only an item's value changes, such as a value object
      // recreated on every render. Removal and layout depend on the item elements alone.
      const elementsChanged =
        previousElements.length !== elements.length ||
        elements.some((itemElement, index) => itemElement !== previousElements[index]);
      // Select items are indexed automatically, so the map holds them in list order.
      const publishedItems = [...map.values()];
      const itemValues = publishedItems.map((item) => item.value);
      const itemTextRefs = publishedItems.map((item) => item.textRef);

      // `selection` is this render's value: the store's copy syncs after this layout effect.
      const { value, multiple } = selection;
      const { isItemEqualToValue } = store.context;
      const isNewItem = (itemValue: unknown, index: number) =>
        index >= previousValues.length ||
        !compareItemEquality(itemValue, previousValues[index], isItemEqualToValue);
      const itemsChanged =
        previousValues.length !== itemValues.length || itemValues.some(isNewItem);
      // An item that newly holds the current value takes the selected index, as when the
      // selected option mounts after the value changed. Items that were already there keep it,
      // so a selection or a controlled change while open doesn't move list navigation.
      const selectsNewItem = itemValues.some(
        (itemValue, index) =>
          isNewItem(itemValue, index) &&
          findSelectionIndex([itemValue], value, isItemEqualToValue, multiple) !== null,
      );

      valuesRef.current = itemValues;
      itemTextRefsRef.current = itemTextRefs;
      if (selectsNewItem) {
        store.update({ itemValues, selectionAnchor: value });
      } else if (itemsChanged) {
        setItemValues(itemValues);
      }
      store.context.syncHighlight();

      // Filtering unmounts options without removing them from the select: the value stays, and
      // `Select.Value` resolves its label from `items` rather than from a mounted option.
      if (filterable) {
        return;
      }

      // Removing the selected items resets the value. The first publish of a mount only
      // reports the items that are there.
      const itemsRemoved = elementsChanged && previousElements.length !== 0;
      if (itemsRemoved) {
        const eventDetails = createChangeEventDetails(REASONS.none);
        const hasItem = (itemValue: any) =>
          findItemIndex(itemValues, itemValue, isItemEqualToValue) !== -1;

        if (!multiple && value != null && !hasItem(value)) {
          const initialSelectedValue = store.context.initialValueRef.current;
          const nextValue =
            initialSelectedValue != null && hasItem(initialSelectedValue)
              ? initialSelectedValue
              : null;
          store.context.setValue(nextValue, eventDetails);
        }

        if (multiple && Array.isArray(value)) {
          const nextValue = value.filter(hasItem);
          if (nextValue.length !== value.length) {
            store.context.setValue(nextValue, eventDetails);
          }
        }
      }

      if (elementsChanged && open() && alignItemWithTriggerActive()) {
        store.update({
          scrollUpArrowVisible: false,
          scrollDownArrowVisible: false,
        });

        const stylesToClear: JSX.CSSProperties = { height: '' };
        clearStyles(positionerElement(), stylesToClear);
        clearStyles(store.context.popupRef.current, stylesToClear);
      }
    });
  };

  // The list doesn't publish when it unmounts with this positioner, so the items it published
  // are cleared here.
  onCleanup(() => {
    valuesRef.current = EMPTY_ARRAY as unknown[];
    itemTextRefsRef.current = EMPTY_ARRAY;
    itemElementsRef.current = EMPTY_ARRAY as Element[];
    setItemValues(EMPTY_ARRAY);
  });

  const contextValue: SelectPositionerContext = {
    get positionerStyles() {
      return positioning.positionerStyles;
    },
    get arrowStyles() {
      return positioning.arrowStyles;
    },
    arrowRef: positioning.arrowRef,
    get arrowUncentered() {
      return positioning.arrowUncentered;
    },
    get align() {
      return positioning.align;
    },
    get physicalSide() {
      return positioning.physicalSide;
    },
    get anchorHidden() {
      return positioning.anchorHidden;
    },
    refs: positioning.refs,
    context: positioning.context,
    get isPositioned() {
      return positioning.isPositioned;
    },
    update: positioning.update,
    get side() {
      return renderedSide();
    },
    get alignItemWithTriggerActive() {
      return alignItemWithTriggerActive();
    },
    setControlledAlignItemWithTrigger,
  };

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    usePositioner(componentProps, state, {
      get styles() {
        return positionerStyles();
      },
      get transitionStatus() {
        return transitionStatus();
      },
      props: elementProps,
      refs: [
        (node: HTMLDivElement) => {
          element = node;
        },
      ],
      get hidden() {
        return !mounted();
      },
      get inert() {
        return !open();
      },
    });

  return (
    <CompositeList
      elementsRef={store.context.listRef}
      labelsRef={store.context.labelsRef}
      onMapChange={onMapChange}
    >
      <SelectPositionerContext value={contextValue}>
        <Show when={mounted() && modal()}>
          <InternalBackdrop inert={inertValue(!open())} cutout={triggerElement()} />
        </Show>
        {renderElement()}
      </SelectPositionerContext>
    </CompositeList>
  );
}

export interface SelectPositionerState {
  /**
   * Whether the component is open.
   */
  open: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side | 'none';
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the anchor element is hidden.
   */
  anchorHidden: boolean;
  /**
   * Whether CSS transitions should be disabled.
   */
  instant: 'click' | 'dismiss' | undefined;
}

export interface SelectPositionerProps
  extends UseAnchorPositioningSharedParameters, BaseUIComponentProps<'div', SelectPositionerState> {
  /**
   * Whether the positioner overlaps the trigger so the selected item's text is aligned with the trigger's value text. This only applies to mouse input and is automatically disabled if there is not enough space.
   * Ignored in a filterable select.
   * @default true
   */
  alignItemWithTrigger?: boolean | undefined;
}

export namespace SelectPositioner {
  export type State = SelectPositionerState;
  export type Props = SelectPositionerProps;
}
