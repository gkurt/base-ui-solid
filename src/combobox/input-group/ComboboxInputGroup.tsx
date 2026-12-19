// Port of packages/react/src/combobox/input-group/ComboboxInputGroup.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. Store
// reads are accessors and the state is a getter object. Solid never calls refs with `null`, so
// `inputGroupElement` is cleared in `onCleanup`.
import { merge, omit, onCleanup } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { contains } from '../../base-utils/shadowDom';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import type { FieldRoot } from '../../field/root/FieldRoot';
import { useComboboxRootContext } from '../root/ComboboxRootContext';
import type { Side } from '../../internals/useAnchorPositioning';
import { triggerStateAttributesMapping } from '../utils/stateAttributesMapping';
import { handleInputPress } from '../utils/handleInputPress';
import { useListEmpty, usePopupSide } from '../utils/parts';

/**
 * A wrapper for the input and its associated controls.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Combobox](https://base-ui.com/react/components/combobox)
 */
export function ComboboxInputGroup(componentProps: ComboboxInputGroup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const fieldRootContext = useFieldRootContext();
  const store = useComboboxRootContext();

  const open = store.useState('open');
  const comboboxDisabled = store.useState('disabled');
  const readOnly = store.useState('readOnly');
  const hasSelectedValue = store.useState('hasSelectedValue');
  const selectionMode = store.useState('selectionMode');

  const popupSide = usePopupSide(store);
  const disabled = comboboxDisabled;
  const listEmpty = useListEmpty();
  const placeholder = () => (selectionMode() === 'none' ? false : !hasSelectedValue());

  const state: ComboboxInputGroup.State = merge(fieldRootContext.state, {
    get open() {
      return open();
    },
    get disabled() {
      return disabled();
    },
    get readOnly() {
      return readOnly();
    },
    get popupSide() {
      return popupSide();
    },
    get listEmpty() {
      return listEmpty();
    },
    get placeholder() {
      return placeholder();
    },
  }) as ComboboxInputGroup.State;

  const setInputGroupElement = store.useStateSetter('inputGroupElement');

  // Solid: see the file header.
  let element: HTMLDivElement | null = null;
  onCleanup(() => {
    if (element && store.state.inputGroupElement === element) {
      setInputGroupElement(null);
    }
  });

  return useRenderElement('div', componentProps, {
    ref: [
      (node: HTMLDivElement) => {
        element = node;
      },
      setInputGroupElement,
    ],
    props: [
      {
        role: 'group',
        onMouseDown(event: MouseEvent & { currentTarget: HTMLElement }) {
          handleInputPress(event, store, store.state.disabled, (target) => {
            return contains(store.context.chipsContainerRef.current, target);
          });
        },
      },
      elementProps,
    ],
    state,
    stateAttributesMapping: triggerStateAttributesMapping,
  });
}

export interface ComboboxInputGroupState extends FieldRoot.State {
  /**
   * Whether the corresponding popup is open.
   */
  open: boolean;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the component should ignore user edits.
   */
  readOnly: boolean;
  /**
   * Indicates which side the corresponding popup is positioned relative to its anchor.
   */
  popupSide: Side | null;
  /**
   * Present when the corresponding items list is empty.
   */
  listEmpty: boolean;
  /**
   * Whether the combobox doesn't have a value.
   */
  placeholder: boolean;
}

export interface ComboboxInputGroupProps extends BaseUIComponentProps<
  'div',
  ComboboxInputGroup.State
> {}

export namespace ComboboxInputGroup {
  export type State = ComboboxInputGroupState;
  export type Props = ComboboxInputGroupProps;
}
