// Port of packages/react/src/combobox/positioner/ComboboxPositioner.tsx
// Solid:
// - A plain function component; the component's `ref` stays in its element props.
// - Contexts are read where children are created, so the positioner context wraps the
//   positioner's `children` instead of the element `usePopupPositioner` returns, which creates its
//   children as it renders. The context value forwards to the positioning result (getters), which
//   only exists once the element (and so its children) is created.
// - `positionerElement` is cleared when the positioner unmounts (Solid never calls refs with
//   `null`).
import { createEffect, merge, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { inertValue } from '../../base-utils/inertValue';
import { signal } from '../../base-utils/signal';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { ComboboxPositionerContext } from './ComboboxPositionerContext';
import { useListEmpty } from '../utils/parts';
import type {
  Side,
  Align,
  UseAnchorPositioningReturnValue,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { useComboboxPortalContext } from '../portal/ComboboxPortalContext';
import { DROPDOWN_COLLISION_AVOIDANCE } from '../../internals/constants';
import { InternalBackdrop } from '../../utils/popups/InternalBackdrop';
import { usePopupPositioner } from '../../utils/popups/popupPositioner';
import { useAnchoredPopupScrollLock } from '../../utils/popups/useAnchoredPopupScrollLock';

/**
 * Positions the popup against the trigger.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxPositioner(componentProps: ComboboxPositioner.Props): JSX.Element {
  const store = useComboboxRootContext();
  const keepMounted = useComboboxPortalContext();

  const modal = store.useState('modal');
  const openMethod = store.useState('openMethod');
  const positionerElement = store.useState('positionerElement');
  const triggerElement = store.useState('triggerElement');
  const inputElement = store.useState('inputElement');
  const inputGroupElement = store.useState('inputGroupElement');
  const inputInsidePopup = store.useState('inputInsidePopup');

  const empty = useListEmpty();

  // Solid: see the file header. Parts created before the result exists read placeholders until
  // the next flush, and an arrow that attached by then is handed to it.
  const [positioningResult, setPositioningResult] = signal<
    UseAnchorPositioningReturnValue | undefined
  >(undefined);
  let pendingArrowElement: Element | null = null;
  const positionerContext: ComboboxPositionerContext = {
    get side() {
      return positioningResult()?.side ?? componentProps.side ?? 'bottom';
    },
    get align() {
      return positioningResult()?.align ?? componentProps.align ?? 'center';
    },
    arrowRef(element) {
      const result = untrack(positioningResult);
      if (result) {
        result.arrowRef(element);
      } else {
        pendingArrowElement = element;
      }
    },
    get arrowUncentered() {
      return positioningResult()?.arrowUncentered ?? false;
    },
    get arrowStyles() {
      return positioningResult()?.arrowStyles ?? {};
    },
    get anchorHidden() {
      return positioningResult()?.anchorHidden ?? false;
    },
    get isPositioned() {
      return positioningResult()?.isPositioned ?? false;
    },
  };

  const { element, positioning, open, mounted } = usePopupPositioner<ComboboxPositionerState>(
    store,
    merge(componentProps, {
      get children() {
        return (
          <ComboboxPositionerContext value={positionerContext}>
            {componentProps.children}
          </ComboboxPositionerContext>
        );
      },
    }) as ComboboxPositioner.Props,
    {
      get keepMounted() {
        return keepMounted();
      },
      positioning: {
        get anchor() {
          return (
            componentProps.anchor ??
            (inputInsidePopup() ? triggerElement() : (inputGroupElement() ?? inputElement()))
          );
        },
        get collisionAvoidance() {
          return componentProps.collisionAvoidance ?? DROPDOWN_COLLISION_AVOIDANCE;
        },
        lazyFlip: true,
      },
      state: {
        get empty() {
          return empty();
        },
      },
    },
  );
  setPositioningResult(() => positioning);
  if (pendingArrowElement) {
    positioning.arrowRef(pendingArrowElement);
    pendingArrowElement = null;
  }

  // Solid: see the file header.
  onCleanup(() => {
    store.set('positionerElement', null);
  });

  useAnchoredPopupScrollLock(
    () => open() && modal(),
    () => openMethod() === 'touch',
    positionerElement,
    triggerElement,
  );

  createEffect(
    () => positioning.side,
    (side) => {
      store.set('popupSide', side);
    },
  );

  return (
    <>
      <Show when={mounted() && modal()}>
        <InternalBackdrop
          inert={inertValue(!open())}
          cutout={inputGroupElement() ?? inputElement() ?? triggerElement()}
        />
      </Show>
      {element}
    </>
  );
}

export interface ComboboxPositionerState {
  /**
   * Whether the popup is currently open.
   */
  open: boolean;
  /**
   * The side of the anchor the component is placed on.
   */
  side: Side;
  /**
   * The alignment of the component relative to the anchor.
   */
  align: Align;
  /**
   * Whether the anchor element is hidden.
   */
  anchorHidden: boolean;
  /**
   * Whether there are no items to display.
   */
  empty: boolean;
  /**
   * Whether CSS transitions should be disabled.
   */
  instant: 'click' | 'dismiss' | undefined;
}

export interface ComboboxPositionerProps
  extends
    UseAnchorPositioningSharedParameters,
    BaseUIComponentProps<'div', ComboboxPositionerState> {}

export namespace ComboboxPositioner {
  export type State = ComboboxPositionerState;
  export type Props = ComboboxPositionerProps;
}
