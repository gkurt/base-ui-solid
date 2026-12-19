// Port of packages/react/src/menubar/MenubarTrigger.tsx
//
// Solid: runs once. `state` is a getter object and `focusEnabled` is read through the props, so
// `useFocus` follows it. `useFocus`'s live `reference` bag is read through `createLiveProps`.
import { untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { ownerDocument } from '../base-utils/owner';
import { EMPTY_OBJECT } from '../base-utils/empty';
import { createLiveProps } from '../base-utils/createLiveProps';
import { useCompositeItem } from '../internals/composite/item/useCompositeItem';
import { useRenderElement } from '../internals/useRenderElement';
import type { BaseUIEvent, HTMLProps } from '../internals/types';
import type { MenuTrigger } from '../menu/trigger/MenuTrigger';
import { useFocus } from '../utils/popups/interactions/useFocus';
import { pressableTriggerOpenStateMapping } from '../utils/popups/popupStateMapping';
import type { PopupInteractionStore } from '../utils/popups/types';

interface MenubarTriggerProps extends Pick<MenuTrigger.Props, 'render' | 'class' | 'style'> {
  store: PopupInteractionStore;
  state: MenuTrigger.State;
  focusEnabled: boolean;
  refs: ((element: any) => void)[];
  // Solid: the returned array mixes props objects of several element types.
  getProps: (menubarProps: HTMLProps) => unknown[];
}

export function MenubarTrigger(props: MenubarTriggerProps): JSX.Element {
  // Solid: these props are fixed for the trigger's lifetime; read them once, untracked.
  const { store, state, refs, getProps } = untrack(() => ({
    store: props.store,
    state: props.state,
    refs: props.refs,
    getProps: props.getProps,
  }));
  const { compositeProps, compositeRef } = useCompositeItem();
  const focusProps = useFocus(store, {
    get enabled() {
      return props.focusEnabled;
    },
  });
  const ignoreClickRef = { current: false };

  // Menubar opens a menu on mousedown and closes it on click. Ignore the click
  // from the opening press even if the menu has already rendered as open.
  const triggerProps = getProps({
    role: 'menuitem',
    onMouseDown(event: MouseEvent) {
      if (!state.open) {
        ignoreClickRef.current = true;
        ownerDocument(event.currentTarget as Element).addEventListener(
          'click',
          () => {
            ignoreClickRef.current = false;
          },
          { once: true },
        );
      }
    },
    onClick(event: BaseUIEvent<MouseEvent>) {
      if (ignoreClickRef.current) {
        ignoreClickRef.current = false;
        event.preventBaseUIHandler();
      }
    },
  } as unknown as HTMLProps);

  return useRenderElement('button', props, {
    state,
    ref: [compositeRef as (element: any) => void, ...refs],
    props: [
      compositeProps,
      createLiveProps(() => (focusProps.reference ?? EMPTY_OBJECT) as HTMLProps),
      ...triggerProps,
    ] as any,
    stateAttributesMapping: pressableTriggerOpenStateMapping,
  });
}
