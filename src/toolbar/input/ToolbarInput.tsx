// Port of packages/react/src/toolbar/input/ToolbarInput.tsx
// Solid: props are read lazily; the metadata is a memo so the item re-registers only when it
// changes.
import { createMemo, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import { useFocusableWhenDisabled } from '../../utils/useFocusableWhenDisabled';
import type { ToolbarRootState } from '../root/ToolbarRoot';
import { useToolbarRootContext } from '../root/ToolbarRootContext';
import { useToolbarGroupContext } from '../group/ToolbarGroupContext';
import { CompositeItem } from '../../internals/composite/item/CompositeItem';

/**
 * A native input element that integrates with Toolbar keyboard navigation.
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI Toolbar](https://base-ui.com/react/components/toolbar)
 */
export function ToolbarInput(componentProps: ToolbarInput.Props): JSX.Element {
  const elementProps = omit(
    componentProps,
    'class',
    'focusableWhenDisabled',
    'render',
    'disabled',
    'style',
  );
  const focusableWhenDisabled = () => componentProps.focusableWhenDisabled ?? true;

  const rootContext = useToolbarRootContext();

  const groupContext = useToolbarGroupContext();

  const disabled = () =>
    rootContext.disabled || groupContext?.disabled || (componentProps.disabled ?? false);

  const itemMetadata = createMemo(() => ({
    disabled: disabled(),
    focusableWhenDisabled: focusableWhenDisabled(),
  }));

  const { props: focusableWhenDisabledProps } = useFocusableWhenDisabled({
    composite: true,
    get disabled() {
      return disabled();
    },
    get focusableWhenDisabled() {
      return focusableWhenDisabled();
    },
    isNativeButton: false,
  });

  const state: ToolbarInputState = {
    get disabled() {
      return disabled();
    },
    get orientation() {
      return rootContext.orientation;
    },
    get focusable() {
      return focusableWhenDisabled();
    },
  };

  const preventWhenDisabled = (event: Event) => {
    if (untrack(disabled)) {
      event.preventDefault();
    }
  };

  const defaultProps: HTMLProps = {
    onClick: preventWhenDisabled,
    onPointerDown: preventWhenDisabled,
  } as HTMLProps;

  return (
    <CompositeItem
      tag="input"
      render={componentProps.render}
      class={componentProps.class}
      style={componentProps.style}
      metadata={itemMetadata()}
      state={state}
      props={[defaultProps, elementProps, focusableWhenDisabledProps]}
    />
  );
}

export interface ToolbarInputState extends ToolbarRootState {
  /**
   * Whether the component is disabled.
   */
  disabled: boolean;
  /**
   * Whether the component remains focusable when disabled.
   */
  focusable: boolean;
}

export interface ToolbarInputProps extends BaseUIComponentProps<'input', ToolbarInputState> {
  /**
   * When `true` the item is disabled.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * When `true` the item remains focusable when disabled.
   * @default true
   */
  focusableWhenDisabled?: boolean | undefined;
  defaultValue?: string | number | string[] | undefined;
}

export namespace ToolbarInput {
  export type State = ToolbarInputState;
  export type Props = ToolbarInputProps;
}
