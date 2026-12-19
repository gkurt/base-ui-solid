// Port of packages/react/src/combobox/chips/ComboboxChips.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The props
// whose key set follows `hasSelectionChips` are a live props object, and the element is created
// inside the providers so the chips in its children register with them. Solid never calls refs
// with `null`, so `chipsContainerRef` is cleared in `onCleanup`.
import { omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { EMPTY_OBJECT } from '../../base-utils/empty';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { ComboboxChipsContext } from './ComboboxChipsContext';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import { handleInputPress } from '../utils/handleInputPress';

/**
 * A container for the chips in a multiselectable input.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxChips(componentProps: ComboboxChips.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const store = useComboboxRootContext();

  const hasSelectionChips = store.useState('hasSelectionChips');

  const chipsRef: { current: Array<HTMLElement | null> } = { current: [] };

  let element: HTMLDivElement | null = null;
  onCleanup(() => {
    if (store.context.chipsContainerRef.current === element) {
      store.context.chipsContainerRef.current = null;
    }
  });

  const renderElement = () =>
    useRenderElement('div', componentProps, {
      ref: (node: HTMLDivElement) => {
        element = node;
        store.context.chipsContainerRef.current = node;
      },
      // NVDA enters browse mode instead of staying in focus mode when navigating with
      // arrow keys inside a container unless it has a toolbar role.
      props: [
        createLiveProps(
          (): HTMLProps => (hasSelectionChips() ? { role: 'toolbar' } : (EMPTY_OBJECT as HTMLProps)),
        ),
        {
          onMouseDown(event: MouseEvent & { currentTarget: HTMLElement }) {
            handleInputPress(event, store, store.state.disabled);
          },
        },
        elementProps,
      ],
    });

  return (
    <ComboboxChipsContext value={chipsRef}>
      <CompositeList elementsRef={chipsRef}>{renderElement()}</CompositeList>
    </ComboboxChipsContext>
  );
}

export interface ComboboxChipsState {}

export interface ComboboxChipsProps extends BaseUIComponentProps<'div', ComboboxChipsState> {}

export namespace ComboboxChips {
  export type State = ComboboxChipsState;
  export type Props = ComboboxChipsProps;
}
