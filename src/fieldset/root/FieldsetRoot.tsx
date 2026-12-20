// Port of packages/react/src/fieldset/root/FieldsetRoot.tsx
// Solid: the state and context value are getter objects; the element is rendered inside the
// provider so its children resolve it. `ref` is a prop.
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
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
  const [legendId, setLegendId] = signal<string | undefined>(undefined);

  const parentContext = useFieldsetRootContext(true);
  const disabled = () => parentContext?.disabled || (componentProps.disabled ?? false);

  const state: FieldsetRootState = {
    get disabled() {
      return disabled();
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, ROOT_DIRECT_PROPS);
  const fastPath =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  const renderElement = () =>
    untrack(() => {
      if (!fastPath) {
        return useRenderElement('fieldset', componentProps, {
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
            omit(componentProps, 'render', 'class', 'style', 'disabled'),
          ],
        });
      }

      const ref = useMergedRefs<HTMLFieldSetElement>(
        untrack(() => componentProps.ref) as any,
        undefined,
      );
      const element = (
        <fieldset
          aria-labelledby={legendId()}
          disabled={disabled()}
          data-disabled={disabled() ? '' : undefined}
          class={resolveClassName(componentProps.class as any, state)}
          style={resolveStyle(componentProps.style as any, state)}
          ref={ref ?? undefined}
        >
          {componentProps.children}
        </fieldset>
      ) as HTMLFieldSetElement;
      spreadOtherProps(element, componentProps, otherKeys!, ROOT_DIRECT_PROPS);
      return element;
    });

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

const ROOT_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'disabled', 'ref', 'children'],
  ['aria-labelledby', 'data-disabled'],
);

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
