// Port of packages/react/src/popover/positioner/PopoverPositioner.tsx
//
// Solid: runs once.
// - Contexts are read where children are created, so the positioner context and the popup tree node
//   wrap the positioner's `children` instead of the element `usePopupPositioner` returns, which
//   creates its children as it renders. The context value forwards to the positioning result
//   (getters), which only exists once the element (and so its children) is created.
// - `positionerElement` is cleared when the positioner unmounts (Solid never calls refs with
//   `null`).
// - The component's `ref` stays in its element props.
import { merge, onCleanup, onSettled, Show, untrack } from 'solid-js';
import { signal } from '../../base-utils/signal';
import type { JSX } from '@solidjs/web';
import { inertValue } from '../../base-utils/inertValue';
import { PopupTreeNode, useRegisterPopupNode } from '../../utils/popups/tree/PopupTree';
import { usePopoverRootContext } from '../root/PopoverRootContext';
import { PopoverPositionerContext } from './PopoverPositionerContext';
import type {
  Side,
  Align,
  UseAnchorPositioningReturnValue,
  UseAnchorPositioningSharedParameters,
} from '../../internals/useAnchorPositioning';
import type { BaseUIComponentProps } from '../../internals/types';
import { usePopoverPortalContext } from '../portal/PopoverPortalContext';
import { InternalBackdrop } from '../../utils/popups/InternalBackdrop';
import { REASONS } from '../../internals/reasons';
import { useTriggerSwitchTransition } from '../../internals/useTriggerSwitchTransition';
import { usePopupPositioner } from '../../utils/popups/popupPositioner';
import { useAnchoredPopupScrollLock } from '../../utils/popups/useAnchoredPopupScrollLock';

/**
 * WORKAROUND(shared bug): `usePopupPositioner` publishes `positionerElement` from the element's ref,
 * which Solid runs before the positioner's children are created. `FloatingFocusManager` derives
 * the element it focuses from `positionerElement` once, so it settles on the positioner instead of
 * the popup inside it, and a modal focus trap then bounces between its own guards. Upstream sets
 * the ref in the commit, once the popup is attached. This publishes the element once the
 * positioner's subtree has settled.
 */
function deferPositionerElement<S extends object>(store: S): S {
  let element: HTMLElement | null = null;
  let settled = false;
  const target = store as S & { set(key: 'positionerElement', value: HTMLElement | null): void };
  onSettled(() => {
    settled = true;
    if (element) {
      target.set('positionerElement', element);
    }
  });
  return new Proxy(store, {
    get(obj, key) {
      if (key === 'useStateSetter') {
        return (stateKey: string) => {
          const setter = (obj as any).useStateSetter(stateKey);
          if (stateKey !== 'positionerElement') {
            return setter;
          }
          return (value: HTMLElement | null) => {
            element = value;
            if (settled) {
              setter(value);
            }
          };
        };
      }
      const value = Reflect.get(obj, key, obj);
      return typeof value === 'function' ? value.bind(obj) : value;
    },
  });
}

/**
 * Positions the popover against the trigger.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Popover](https://base-ui.com/react/components/popover)
 */
export function PopoverPositioner(componentProps: PopoverPositioner.Props): JSX.Element {
  const store = usePopoverRootContext();
  const keepMounted = usePopoverPortalContext();
  const nodeId = store.useState('popupNodeId');
  useRegisterPopupNode(nodeId);

  // Solid: see the file header. The context reads the positioning result through a signal, so
  // parts created before the result exists read placeholders until the next flush, and an arrow
  // that attached by then is handed to it.
  const [positioningResult, setPositioningResult] = signal<
    UseAnchorPositioningReturnValue | undefined
  >(undefined);
  let pendingArrowElement: Element | null = null;
  const positionerContext: PopoverPositionerContext = {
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
    get context() {
      return positioningResult()!.context;
    },
  };

  const { element, positioning, open, mounted } = usePopupPositioner(
    deferPositionerElement(store),
    merge(componentProps, {
      get children() {
        return (
          <PopoverPositionerContext value={positionerContext}>
            <PopupTreeNode id={nodeId()}>{componentProps.children}</PopupTreeNode>
          </PopoverPositionerContext>
        );
      },
    }) as PopoverPositioner.Props,
    {
      get keepMounted() {
        return keepMounted();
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

  const openReason = store.useState('openChangeReason');
  const triggerElement = store.useState('activeTriggerElement');
  const modal = store.useState('modal');
  const openMethod = store.useState('openMethod');
  const positionerElement = store.useState('positionerElement');
  const domReference = store.useState('anchorElement');

  useTriggerSwitchTransition({
    store,
    get domReference() {
      return domReference();
    },
    get positionerElement() {
      return positionerElement();
    },
    get open() {
      return open();
    },
  });

  const trueModalNonHover = () => modal() === true && openReason() !== REASONS.triggerHover;

  useAnchoredPopupScrollLock(
    () => open() && trueModalNonHover(),
    () => openMethod() === 'touch',
    positionerElement,
    triggerElement,
  );

  return (
    <>
      <Show when={mounted() && trueModalNonHover()}>
        <InternalBackdrop inert={inertValue(!open())} cutout={triggerElement()} />
      </Show>
      {element}
    </>
  );
}

export interface PopoverPositionerState {
  /**
   * Whether the popover is currently open.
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
   * Whether CSS transitions should be disabled.
   */
  instant: string | undefined;
}

export interface PopoverPositionerProps
  extends
    UseAnchorPositioningSharedParameters,
    BaseUIComponentProps<'div', PopoverPositionerState> {}

export namespace PopoverPositioner {
  export type State = PopoverPositionerState;
  export type Props = PopoverPositionerProps;
}
