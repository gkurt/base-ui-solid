// Port of packages/react/src/slider/root/SliderRoot.tsx
// Solid:
// - Props are read lazily; `state` and the context value are objects with getters, and the
//   element renders inside the providers (as `CompositeList`'s child) so the parts resolve them.
// - `useStableCallback` callbacks are plain functions. They read reactive values untracked, since
//   they can run inside effect apply phases.
// - The `max > min` dev warning runs from an effect on `min`/`max` (upstream: every render).
// - Solid-only: without a `render` prop the element binds its attributes directly in JSX and
//   spreads only the user's other props (`utils/directProps.ts`).
import { createEffect, createMemo, isStatic, omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { ownerDocument } from '../../base-utils/owner';
import { useControlled } from '../../base-utils/useControlled';
import { warn } from '../../base-utils/warn';
import { clamp } from '../../base-utils/clamp';
import { areArraysEqual } from '../../base-utils/areArraysEqual';
import { activeElement, contains } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps, HTMLProps, Orientation } from '../../internals/types';
import {
  createChangeEventDetails,
  createGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import type {
  BaseUIChangeEventDetails,
  BaseUIGenericEventDetails,
} from '../../internals/createBaseUIEventDetails';
import { useValueChanged } from '../../internals/useValueChanged';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useRenderElement } from '../../internals/useRenderElement';
import { mergeProps } from '../../merge-props';
import { CompositeList } from '../../internals/composite/list/CompositeList';
import type { CompositeMetadata } from '../../internals/composite/list/CompositeList';
import type { FieldRootState } from '../../field/root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useRegisterFieldControl } from '../../internals/field-register-control/useRegisterFieldControl';
import { useFormContext } from '../../internals/form-context/FormContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { resolveAriaLabelledBy, getDefaultLabelId } from '../../utils/resolveAriaLabelledBy';
import { asc } from '../utils/asc';
import { getSliderValue } from '../utils/getSliderValue';
import { validateMinimumDistance } from '../utils/validateMinimumDistance';
import type { ThumbMetadata } from '../thumb/SliderThumb';
import { sliderStateAttributesMapping } from './stateAttributesMapping';
import { SliderRootContext } from './SliderRootContext';
import { REASONS } from '../../internals/reasons';

function areValuesEqual(
  newValue: number | readonly number[],
  oldValue: number | readonly number[] | undefined,
) {
  return (
    newValue === oldValue ||
    (Array.isArray(newValue) && Array.isArray(oldValue) && areArraysEqual(newValue, oldValue))
  );
}

/**
 * Groups all parts of the slider.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderRoot<Value extends number | readonly number[]>(
  componentProps: SliderRoot.Props<Value>,
): JSX.Element {
  const getElementProps = () =>
    omit(
      componentProps,
      'aria-labelledby',
      'class',
      'defaultValue',
      'disabled',
      'id',
      'format',
      'largeStep',
      'locale',
      'render',
      'max',
      'min',
      'minStepsBetweenValues',
      'form',
      'name',
      'onValueChange',
      'onValueCommitted',
      'orientation',
      'step',
      'thumbCollisionBehavior',
      'thumbAlignment',
      'value',
      'style',
    );
  const disabledProp = () => componentProps.disabled ?? false;
  const largeStep = () => componentProps.largeStep ?? 10;
  const max = () => componentProps.max ?? 100;
  const min = () => componentProps.min ?? 0;
  const minStepsBetweenValues = () => componentProps.minStepsBetweenValues ?? 0;
  const orientation = () => componentProps.orientation ?? 'horizontal';
  const step = () => componentProps.step ?? 1;
  const thumbCollisionBehavior = () => componentProps.thumbCollisionBehavior ?? 'push';
  const thumbAlignment = () => componentProps.thumbAlignment ?? 'center';

  const id = useBaseUiId(() => componentProps.id as string | undefined);
  const defaultLabelId = () => getDefaultLabelId(id());
  const onValueChange = (value: number | number[], eventDetails: SliderRoot.ChangeEventDetails) =>
    (
      componentProps.onValueChange as
        | ((value: number | number[], eventDetails: SliderRoot.ChangeEventDetails) => void)
        | undefined
    )?.(value, eventDetails);
  const onValueCommitted = (
    value: number | readonly number[],
    eventDetails: SliderRoot.CommitEventDetails,
  ) =>
    (
      componentProps.onValueCommitted as
        | ((value: number | readonly number[], eventDetails: SliderRoot.CommitEventDetails) => void)
        | undefined
    )?.(value, eventDetails);

  const { clearErrors } = useFormContext();
  const fieldRootContext = useFieldRootContext();
  const { setTouched, setDirty, validation } = fieldRootContext;
  const labelableContext = useLabelableContext();
  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const ariaLabelledby = () =>
    (componentProps['aria-labelledby'] as string | undefined) ??
    resolveAriaLabelledBy(labelableContext.labelId, labelId());
  const disabled = () => (fieldRootContext.disabled ?? false) || disabledProp();
  const name = () => fieldRootContext.name ?? componentProps.name;

  // The internal value is potentially unsorted, e.g. to support frozen arrays
  // https://github.com/mui/material-ui/pull/28472
  const [valueUnwrapped, setValueUnwrapped] = useControlled<number | readonly number[]>({
    controlled: () => componentProps.value,
    default: untrack(() => componentProps.defaultValue ?? min()),
    name: 'Slider',
  });

  const sliderRef = { current: null as HTMLElement | null };
  const controlRef = { current: null as HTMLElement | null };
  const thumbRefs = { current: [] as (HTMLElement | null)[] };
  // The px distance between the pointer and the center of a pressed thumb.
  const pressedThumbCenterOffsetRef = { current: null as number | null };
  // The index of the pressed thumb, or the closest thumb if the `Control` was pressed.
  // This is updated on pointerdown, which is sooner than the `active/activeIndex`
  // state which is updated later when the nested `input` receives focus.
  const pressedThumbIndexRef = { current: -1 };
  const lastChangeReasonRef = { current: REASONS.none as SliderRoot.ChangeEventReason };

  // We can't use the :active browser pseudo-classes.
  // - The active state isn't triggered when clicking on the rail.
  // - The active state isn't transferred when inversing a range slider.
  const [active, setActiveState] = signal(-1);
  const [lastUsedThumbIndex, setLastUsedThumbIndex] = signal(-1);
  const [dragging, setDragging] = signal(false);
  const [thumbMap, setThumbMap] = signal(new Map<Node, CompositeMetadata<ThumbMetadata>>());
  const [indicatorPosition, setIndicatorPosition] = signal<(number | undefined)[]>([
    undefined,
    undefined,
  ]);

  const setActive = (value: number) => {
    setActiveState(value);

    if (value !== -1) {
      setLastUsedThumbIndex(value);
    }
  };

  const registerFieldControlRef = (element: Element | null) => {
    if (element) {
      controlRef.current = element as HTMLElement;
    }
  };

  const range = () => Array.isArray(valueUnwrapped());

  const values = createMemo<readonly number[]>(() => {
    const current = valueUnwrapped();
    if (!Array.isArray(current)) {
      return [clamp(current as number, min(), max())];
    }
    return current.map((value) => clamp(value, min(), max())).sort(asc);
  });

  const fieldValue = () => (range() ? values() : values()[0]);

  useRegisterFieldControl(
    validation.inputRef,
    id,
    fieldValue,
    undefined,
    () => !disabled(),
    () => componentProps.name,
  );

  // Solid: outside a form and a field there is nothing to notify, so the effect is not created.
  if (clearErrors !== NOOP || setDirty !== NOOP || validation.change !== NOOP) {
    useValueChanged(fieldValue, () => {
      // Solid: runs in an effect callback, so the latest values are read untracked.
      untrack(() => {
        const currentFieldValue = fieldValue();
        clearErrors(name());

        validation.change(currentFieldValue);

        const initialValue = fieldRootContext.validityData.initialValue as
          | number
          | readonly number[]
          | undefined;
        setDirty(!areValuesEqual(currentFieldValue, initialValue));
      });
    });
  }

  const setValue = (newValue: number | number[], details: SliderRoot.ChangeEventDetails) => {
    if (Number.isNaN(newValue) || areValuesEqual(newValue, untrack(valueUnwrapped))) {
      return false;
    }

    // Redefine target to allow name and value to be read.
    // This allows seamless integration with the most popular form libraries.
    // https://github.com/mui/material-ui/issues/13485#issuecomment-676048492
    // Clone the event to not override `target` of the original event.
    const nativeEvent = details.event;
    const EventConstructor = nativeEvent.constructor as typeof Event;
    const clonedEvent = new EventConstructor(nativeEvent.type, nativeEvent);

    Object.defineProperty(clonedEvent, 'target', {
      writable: true,
      value: { value: newValue, name: untrack(name) },
    });

    details.event = clonedEvent;

    onValueChange(newValue, details);

    if (details.isCanceled) {
      return false;
    }

    lastChangeReasonRef.current = details.reason;

    setValueUnwrapped(newValue as Value);

    return true;
  };

  const handleInputChange = (valueInput: number, index: number, event: KeyboardEvent | Event) =>
    untrack(() => {
      const newValue = getSliderValue(valueInput, index, min(), max(), range(), values());

      if (validateMinimumDistance(newValue, step(), minStepsBetweenValues())) {
        const reason = 'key' in event ? REASONS.keyboard : REASONS.inputChange;
        const applied = setValue(
          newValue,
          createChangeEventDetails(reason, event as any, undefined, {
            activeThumbIndex: index,
          }),
        );
        setTouched(true);

        if (applied) {
          onValueCommitted(newValue, createGenericEventDetails(reason, event as any));
        }
      }
    });

  /* istanbul ignore else -- `process.env.NODE_ENV` is a build-time constant under test */
  if (process.env.NODE_ENV !== 'production') {
    // Solid: upstream checks on every render; here when `min` or `max` change.
    createEffect(
      () => min() >= max(),
      (invalid) => {
        if (invalid) {
          warn('Slider `max` must be greater than `min`.');
        }
      },
    );
  }

  createEffect(
    () => [active(), disabled()] as const,
    ([activeValue, disabledValue]) => {
      if (!disabledValue) {
        return;
      }

      const activeEl = activeElement(ownerDocument(sliderRef.current));
      if (contains(sliderRef.current, activeEl)) {
        // This is necessary because Firefox and Safari will keep focus
        // on a disabled element:
        // https://codesandbox.io/p/sandbox/mui-pr-22247-forked-h151h?file=/src/App.js
        (activeEl as HTMLElement).blur();
      }

      if (activeValue !== -1) {
        setActive(-1);
      }
    },
  );

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const fieldState = fieldRootContext.state;
  const state: SliderRootState = {
    get touched() {
      return fieldState.touched;
    },
    get dirty() {
      return fieldState.dirty;
    },
    get valid() {
      return fieldState.valid;
    },
    get filled() {
      return fieldState.filled;
    },
    get focused() {
      return fieldState.focused;
    },
    get activeThumbIndex() {
      return active();
    },
    get disabled() {
      return disabled();
    },
    get dragging() {
      return dragging();
    },
    get orientation() {
      return orientation();
    },
    get max() {
      return max();
    },
    get min() {
      return min();
    },
    get minStepsBetweenValues() {
      return minStepsBetweenValues();
    },
    get step() {
      return step();
    },
    get values() {
      return values();
    },
  };

  const contextValue: SliderRootContext = {
    controlRef,
    validation,
    get format() {
      return componentProps.format;
    },
    handleInputChange,
    get indicatorPosition() {
      return indicatorPosition();
    },
    get inset() {
      return thumbAlignment() !== 'center';
    },
    get isArrayValue() {
      return range();
    },
    get labelId() {
      return ariaLabelledby();
    },
    get rootLabelId() {
      return defaultLabelId();
    },
    get largeStep() {
      return largeStep();
    },
    get lastUsedThumbIndex() {
      return lastUsedThumbIndex();
    },
    lastChangeReasonRef,
    get form() {
      return componentProps.form;
    },
    get locale() {
      return componentProps.locale;
    },
    get name() {
      return name();
    },
    onValueCommitted,
    pressedThumbCenterOffsetRef,
    pressedThumbIndexRef,
    registerFieldControlRef,
    get renderBeforeHydration() {
      return thumbAlignment() === 'edge';
    },
    setActive,
    setDragging,
    setIndicatorPosition,
    setLabelId,
    setValue,
    state,
    get thumbCollisionBehavior() {
      return thumbCollisionBehavior();
    },
    get thumbMap() {
      return thumbMap();
    },
    thumbRefs,
  };

  // Solid: called from the list's children, so the element resolves the contexts.
  const renderMergedElement = () =>
    untrack(() =>
      useRenderElement('div', componentProps, {
        state,
        ref: [sliderRef],
        props: [
          {
            get 'aria-labelledby'() {
              return ariaLabelledby();
            },
            get id() {
              return id();
            },
            role: 'group',
          },
          getElementProps(),
          // Solid: `getValidationProps` copies the props it receives into a memo, which would
          // re-create `children` whenever a prop changes, so they skip the copy.
          (props: HTMLProps) =>
            mergeProps(validation.getValidationProps(disabled, omit(props, 'children')), {
              get children() {
                return props.children;
              },
            }),
        ],
        stateAttributesMapping: sliderStateAttributesMapping,
      }),
    );

  // Solid-only: see the header. The merged path is kept for a `render` prop, props passed through
  // a spread, and a prop that sets an attribute bound here.
  const otherKeys = getOtherPropKeys(componentProps, ROOT_DIRECT_PROPS);
  const renderElement =
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
      ? createRenderFastPath(otherKeys)
      : renderMergedElement;

  function createRenderFastPath(keys: string[]) {
    const ref = useMergedRefs<HTMLDivElement>(
      untrack(() => componentProps.ref) as any,
      sliderRef as { current: HTMLDivElement | null },
    );
    const describedProps = validation.getValidationProps(disabled, componentProps as HTMLProps);
    // Solid: called from the list's children, so the children resolve the contexts.
    return () => {
      const valid = () => state.valid;
      const element = (
        <div
          id={id()}
          role="group"
          aria-labelledby={ariaLabelledby()}
          aria-describedby={describedProps['aria-describedby']}
          aria-invalid={ariaValue(describedProps['aria-invalid'])}
          data-disabled={state.disabled ? '' : undefined}
          data-touched={state.touched ? '' : undefined}
          data-dirty={state.dirty ? '' : undefined}
          data-valid={valid() === true ? '' : undefined}
          data-invalid={valid() === false ? '' : undefined}
          data-filled={state.filled ? '' : undefined}
          data-focused={state.focused ? '' : undefined}
          data-dragging={state.dragging ? '' : undefined}
          data-orientation={state.orientation}
          class={resolveClassName(componentProps.class as any, state)}
          style={resolveStyle(componentProps.style as any, state)}
          ref={ref ?? undefined}
        >
          {componentProps.children}
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, keys, ROOT_DIRECT_PROPS);
      return element;
    };
  }

  return (
    <SliderRootContext value={contextValue}>
      <CompositeList<ThumbMetadata>
        elementsRef={thumbRefs}
        onMapChange={(map) => setThumbMap(map as Map<Node, CompositeMetadata<ThumbMetadata>>)}
      >
        {renderElement()}
      </CompositeList>
    </SliderRootContext>
  );
}

const ROOT_DIRECT_PROPS = createDirectProps(
  [
    'aria-labelledby',
    'class',
    'defaultValue',
    'disabled',
    'id',
    'format',
    'largeStep',
    'locale',
    'render',
    'max',
    'min',
    'minStepsBetweenValues',
    'form',
    'name',
    'onValueChange',
    'onValueCommitted',
    'orientation',
    'step',
    'thumbCollisionBehavior',
    'thumbAlignment',
    'value',
    'style',
    'ref',
    'children',
    // Merged into the bound value by `getValidationProps`.
    'aria-describedby',
    'aria-invalid',
  ],
  [
    'role',
    'data-disabled',
    'data-touched',
    'data-dirty',
    'data-valid',
    'data-invalid',
    'data-filled',
    'data-focused',
    'data-dragging',
    'data-orientation',
  ],
);

/** Solid: booleans become `"true"`/`"false"`, as `mergeProps` does for `aria-*` props. */
function ariaValue(value: unknown): any {
  return typeof value === 'boolean' ? String(value) : value;
}

export interface SliderRootState extends FieldRootState {
  /**
   * The index of the active thumb.
   */
  activeThumbIndex: number;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  /**
   * Whether the thumb is currently being dragged.
   */
  dragging: boolean;
  /**
   * The maximum value.
   */
  max: number;
  /**
   * The minimum value.
   */
  min: number;
  /**
   * The minimum steps between values in a range slider.
   * @default 0
   */
  minStepsBetweenValues: number;
  /**
   * The component orientation.
   */
  orientation: Orientation;
  /**
   * The step increment of the slider when incrementing or decrementing. It will snap
   * to multiples of this value. Decimal values are supported.
   * @default 1
   */
  step: number;
  /**
   * The raw number value of the slider.
   */
  values: readonly number[];
}

export interface SliderRootProps<
  Value extends number | readonly number[] = number | readonly number[],
> extends BaseUIComponentProps<'div', SliderRootState> {
  /**
   * The uncontrolled value of the slider when it's initially rendered.
   *
   * To render a controlled slider, use the `value` prop instead.
   */
  defaultValue?: Value | undefined;
  /**
   * Whether the slider should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Options to format the value.
   */
  format?: Intl.NumberFormatOptions | undefined;
  /**
   * The locale used by `Intl.NumberFormat` when formatting the value.
   * Defaults to the user's runtime locale.
   * When server rendering, `en-US` is used until hydration.
   */
  locale?: Intl.LocalesArgument | undefined;
  /**
   * The maximum allowed value of the slider.
   * Should not be equal to min.
   * @default 100
   */
  max?: number | undefined;
  /**
   * The minimum allowed value of the slider.
   * Should not be equal to max.
   * @default 0
   */
  min?: number | undefined;
  /**
   * The minimum steps between values in a range slider.
   * @default 0
   */
  minStepsBetweenValues?: number | undefined;
  /**
   * Identifies the field when a form is submitted.
   */
  name?: string | undefined;
  /**
   * Identifies the form that owns the slider inputs.
   * Useful when the slider is rendered outside the form.
   */
  form?: string | undefined;
  /**
   * The component orientation.
   * @default 'horizontal'
   */
  orientation?: Orientation | undefined;
  /**
   * The granularity with which the slider can step through values. (A "discrete" slider.)
   * The `min` prop serves as the origin for the valid values.
   * We recommend (max - min) to be evenly divisible by the step.
   * @default 1
   */
  step?: number | undefined;
  /**
   * The granularity with which the slider can step through values when using Page Up/Page Down or Shift + Arrow Up/Arrow Down.
   * @default 10
   */
  largeStep?: number | undefined;
  /**
   * How the thumb(s) are aligned relative to `Slider.Control` when the value is at `min` or `max`:
   * - `center`: The center of the thumb is aligned with the control edge
   * - `edge`: The thumb is inset within the control such that its edge is aligned with the control edge
   * - `edge-client-only`: Same as `edge` but renders after React hydration on the client, reducing bundle size in return
   * @default 'center'
   */
  thumbAlignment?: 'center' | 'edge' | 'edge-client-only' | undefined;
  /**
   * Controls how thumbs behave when they collide during pointer interactions.
   *
   * - `'push'` (default): Thumbs push each other without restoring their previous positions when dragged back.
   * - `'swap'`: Thumbs swap places when dragged past each other.
   * - `'none'`: Thumbs cannot move past each other; excess movement is ignored.
   *
   * @default 'push'
   */
  thumbCollisionBehavior?: 'push' | 'swap' | 'none' | undefined;
  /**
   * The value of the slider.
   * For range sliders, provide an array with one value per thumb.
   */
  value?: Value | undefined;
  /**
   * Callback function that is fired when the slider's value changed.
   * Receives the new value as the first argument; the originating event is
   * available as `eventDetails.event`. The value is also reflected on
   * `eventDetails.event.target.value` for form integration.
   *
   * The `eventDetails.reason` indicates what triggered the change:
   *
   * - `'input-change'` when the hidden range input emits a change event (for example, via form integration)
   * - `'track-press'` when the control track is pressed
   * - `'drag'` while dragging a thumb
   * - `'keyboard'` for keyboard input
   * - `'none'` when the change is triggered without a specific interaction
   */
  onValueChange?:
    | ((
        value: Value extends number ? number : Value,
        eventDetails: SliderRoot.ChangeEventDetails,
      ) => void)
    | undefined;
  /**
   * Callback function that is fired when a value change is committed.
   * Does not fire if the value did not change, or if the change was canceled.
   * **Warning**: This is a generic event, not a change event.
   *
   * The `eventDetails.reason` indicates what triggered the commit:
   *
   * - `'drag'` while dragging a thumb
   * - `'track-press'` when the control track is pressed
   * - `'keyboard'` for keyboard input
   * - `'input-change'` when the hidden range input emits a change event (for example, via form integration)
   * - `'none'` when the commit occurs without a specific interaction
   */
  onValueCommitted?:
    | ((
        value: Value extends number ? number : Value,
        eventDetails: SliderRoot.CommitEventDetails,
      ) => void)
    | undefined;
}

export interface SliderRootChangeEventCustomProperties {
  /**
   * The index of the active thumb at the time of the change.
   */
  activeThumbIndex: number;
}

export type SliderRootChangeEventReason =
  | typeof REASONS.inputChange
  | typeof REASONS.trackPress
  | typeof REASONS.drag
  | typeof REASONS.keyboard
  | typeof REASONS.none;
export type SliderRootChangeEventDetails = BaseUIChangeEventDetails<
  SliderRoot.ChangeEventReason,
  SliderRootChangeEventCustomProperties
>;

export type SliderRootCommitEventReason =
  | typeof REASONS.inputChange
  | typeof REASONS.trackPress
  | typeof REASONS.drag
  | typeof REASONS.keyboard
  | typeof REASONS.none;
export type SliderRootCommitEventDetails = BaseUIGenericEventDetails<SliderRoot.CommitEventReason>;

export namespace SliderRoot {
  export type State = SliderRootState;
  export type Props<Value extends number | readonly number[] = number | readonly number[]> =
    SliderRootProps<Value>;
  export type ChangeEventReason = SliderRootChangeEventReason;
  export type ChangeEventDetails = SliderRootChangeEventDetails;
  export type CommitEventReason = SliderRootCommitEventReason;
  export type CommitEventDetails = SliderRootCommitEventDetails;
}
