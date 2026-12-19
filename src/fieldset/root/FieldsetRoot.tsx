// Port of packages/react/src/fieldset/root/FieldsetRoot.tsx
// Solid: the state and context value are getter objects; the element is rendered inside the
// provider so its children resolve it. `ref` is a prop.
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { FieldsetRootContext, useFieldsetRootContext } from './FieldsetRootContext';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';

/**
 * Groups a shared legend with related controls.
 * Renders a `<fieldset>` element.
 *
 * Documentation: [Base UI Fieldset](https://base-ui.com/react/components/fieldset)
 */
export function FieldsetRoot(componentProps: FieldsetRoot.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style', 'disabled');

  const [legendId, setLegendId] = signal<string | undefined>(undefined);

  const parentContext = useFieldsetRootContext(true);
  const disabled = () => parentContext?.disabled || (componentProps.disabled ?? false);

  const state: FieldsetRootState = {
    get disabled() {
      return disabled();
    },
  };

  const renderElement = () =>
    untrack(() =>
      useRenderElement('fieldset', componentProps, {
        state,
        props: [
          {
            get 'aria-labelledby'() {
              return legendId();
            },
            get disabled() {
              return disabled();
            },
          },
          elementProps,
        ],
      }),
    );

  const contextValue: FieldsetRootContext = {
    get legendId() {
      return legendId();
    },
    setLegendId,
    get disabled() {
      return disabled();
    },
  };

  return <FieldsetRootContext value={contextValue}>{renderElement()}</FieldsetRootContext>;
}

export interface FieldsetRootState {
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
}

export interface FieldsetRootProps extends BaseUIComponentProps<'fieldset', FieldsetRootState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `''`).
   */
  disabled?: boolean | undefined;
}

export namespace FieldsetRoot {
  export type State = FieldsetRootState;
  export type Props = FieldsetRootProps;
}
