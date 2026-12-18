import { signal } from '../utils/signal';
import { onCleanup, untrack } from 'solid-js';
import { createBaseUIId, renderElement, type BaseUIComponentProps } from '../utils';
import { FieldsetContext, useFieldsetContext, type FieldsetContextValue } from './context';

export interface FieldsetState {
  disabled: boolean;
}

export interface FieldsetRootProps extends BaseUIComponentProps<'fieldset', FieldsetState> {
  disabled?: boolean;
}

/** Groups a shared legend with related controls. Renders a `<fieldset>`. */
function FieldsetRoot(props: FieldsetRootProps) {
  const parent = useFieldsetContext();
  const [legendId, setLegendId] = signal<string>();
  const disabled = () => !!props.disabled || !!parent?.disabled();
  const state: FieldsetState = {
    get disabled() {
      return disabled();
    },
  };
  const ctx: FieldsetContextValue = { disabled, legendId, setLegendId };
  return (
    <FieldsetContext value={ctx}>
      {renderElement({
        tag: 'fieldset',
        props,
        state,
        omit: ['disabled'],
        internal: {
          get disabled() {
            return disabled() || undefined;
          },
          get 'aria-labelledby'() {
            return legendId();
          },
        },
      })}
    </FieldsetContext>
  );
}

export interface FieldsetLegendProps extends BaseUIComponentProps<'div', FieldsetState> {}

/** An accessible label automatically associated with the fieldset. Renders a `<div>`. */
function FieldsetLegend(props: FieldsetLegendProps) {
  const ctx = useFieldsetContext();
  const id = untrack(() => props.id) || createBaseUIId('fieldset-legend');
  ctx?.setLegendId(id);
  onCleanup(() => ctx?.setLegendId(undefined));
  const state: FieldsetState = {
    get disabled() {
      return !!ctx?.disabled();
    },
  };
  return renderElement({ tag: 'div', props, state, internal: { id } });
}

export const Fieldset = { Root: FieldsetRoot, Legend: FieldsetLegend };
