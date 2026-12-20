// Port of packages/react/src/slider/thumb/SliderThumb.tsx
// Solid:
// - Props and context values are read lazily; the styles and the input props are getters.
// - `useStableCallback` callbacks are plain functions; `getInsetPosition` runs from effects, so it
//   reads reactive values untracked. `ReactDOM.flushSync(update)` becomes `update(); flush()`.
// - React's `onChange` on the range input becomes `onInput` and `onChange`: React listens to both
//   and drops the second via its value tracker; here `setValue` drops the unchanged one. Solid has
//   no controlled inputs, so the handler puts the DOM value back to the rendered one first (a
//   rejected change then leaves it in place, an applied one is written by the `value` binding).
// - React-only: `PrehydrationScript` and `useIsHydrating`. The `edge` alignment's pre-hydration
//   script positions server-rendered thumbs before React hydrates; without SSR hydration the
//   thumbs are positioned by the layout effects alone (hidden until measured).
// - The forwarded `tabIndex` prop is `tabindex`.
// - Solid-only: the nested input binds its attributes and handlers directly in JSX (its props
//   come from named component props only, so nothing is spread on it), with its style as CSS
//   text. Without a `render` prop the thumb element binds its attributes directly too and spreads
//   only the user's other props (`utils/directProps.ts`).
import { createEffect, createMemo, flush, isStatic, omit, onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { visuallyHidden } from '../../base-utils/visuallyHidden';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { ownerWindow } from '../../base-utils/owner';
import { clamp } from '../../base-utils/clamp';
import { formatNumber } from '../../base-utils/formatNumber';
import { contains } from '../../base-utils/shadowDom';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps, BaseUIEvent, HTMLProps } from '../../internals/types';
import { makeEventPreventable, mergeProps } from '../../merge-props';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { useFormatLocale } from '../../utils/useFormatLocale';
import { useRenderElement } from '../../internals/useRenderElement';
import { valueToPercent } from '../../utils/valueToPercent';
import {
  ARROW_UP,
  ARROW_RIGHT,
  ARROW_LEFT,
  HOME,
  END,
  COMPOSITE_KEYS,
  PAGE_UP,
  PAGE_DOWN,
} from '../../internals/composite/composite';
import { useCompositeListItem } from '../../internals/composite/list/useCompositeListItem';
import { useDirection } from '../../internals/direction-context/DirectionContext';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { useSetFieldFocused } from '../../internals/field-root-context/useSetFieldFocused';
import { matchesFocusVisible } from '../../utils/popups/element';
import { useLabelableId } from '../../internals/labelable-provider/useLabelableId';
import { getMidpoint } from '../utils/getMidpoint';
import { getSliderValue } from '../utils/getSliderValue';
import { getDecimalPrecision } from '../../utils/decimal';
import { roundValueToStep } from '../utils/roundValueToStep';
import type { SliderRootState } from '../root/SliderRoot';
import { useSliderRootContext } from '../root/SliderRootContext';
import { sliderStateAttributesMapping } from '../root/stateAttributesMapping';
import * as SliderThumbDataAttributes from './SliderThumbDataAttributes';

const ALL_KEYS = new Set([...COMPOSITE_KEYS, PAGE_UP, PAGE_DOWN]);

// Solid-only: the input's style as CSS text (one `cssText` write instead of one `setProperty`
// per property).
const INPUT_CSS = Object.entries({
  ...visuallyHidden,
  // So that VoiceOver's focus indicator matches the thumb's position and dimensions
  top: '0',
  width: '100%',
  height: '100%',
})
  .map(([property, value]) => `${property}:${value}`)
  .join(';');

type ThumbInputEvent<E extends Event> = BaseUIEvent<E> & { currentTarget: HTMLInputElement };

type InputEventHandler<E extends Event> = (event: E & { currentTarget: HTMLInputElement }) => void;

function getDefaultAriaValueText(
  values: readonly number[],
  index: number,
  format: Intl.NumberFormatOptions | undefined,
  locale: Intl.LocalesArgument | undefined,
): string | undefined {
  if (index < 0) {
    return undefined;
  }

  if (values.length === 2) {
    return `${formatNumber(values[index], locale, format)} ${index === 0 ? 'start' : 'end'} range`;
  }

  return format ? formatNumber(values[index], locale, format) : undefined;
}

function getNewValue(
  thumbValue: number,
  increment: number,
  direction: number,
  min: number,
  max: number,
): number {
  const value = thumbValue + increment * direction;
  const roundedValue = Number(
    value.toFixed(
      Math.max(
        getDecimalPrecision(thumbValue),
        getDecimalPrecision(increment),
        getDecimalPrecision(min),
      ),
    ),
  );
  return clamp(roundedValue, min, max);
}

/**
 * The draggable part of the slider at the tip of the indicator.
 * Renders a `<div>` element and a nested `<input type="range">`.
 *
 * Documentation: [Base UI Slider](https://base-ui.com/react/components/slider)
 */
export function SliderThumb(componentProps: SliderThumb.Props): JSX.Element {
  const getElementProps = () =>
    omit(
      componentProps,
      'render',
      'children',
      'class',
      'aria-describedby',
      'aria-label',
      'aria-labelledby',
      'aria-valuetext',
      'disabled',
      'getAriaLabel',
      'getAriaValueText',
      'id',
      'index',
      'inputRef',
      'onBlur',
      'onFocus',
      'onKeyDown',
      'tabindex',
      'style',
    );

  const id = useBaseUiId(() => componentProps.id as string | undefined);

  const rootContext = useSliderRootContext();
  const {
    controlRef,
    validation,
    handleInputChange,
    pressedThumbCenterOffsetRef,
    pressedThumbIndexRef,
    setActive,
    setIndicatorPosition,
    state,
    thumbRefs,
  } = rootContext;
  // Resolved here rather than in Root, since this part can hydrate later, e.g. inside Suspense.
  const formatLocale = () => useFormatLocale(rootContext.locale);

  const direction = useDirection();

  const disabled = () => (componentProps.disabled ?? false) || state.disabled;
  const sliderValues = () => state.values;
  const range = () => sliderValues().length > 1;
  const vertical = () => state.orientation === 'vertical';
  const rtl = () => direction() === 'rtl';

  const fieldRootContext = useFieldRootContext();
  const { setTouched } = fieldRootContext;

  const thumbRef = { current: null as HTMLElement | null };
  const inputRef = { current: null as HTMLInputElement | null };
  const setFocused = useSetFieldFocused(disabled, inputRef);
  const restoringFocusVisibleRef = { current: false };

  // Solid: refs are never called with `null`, so the element refs are released on cleanup.
  onCleanup(() => {
    thumbRef.current = null;
    inputRef.current = null;
  });

  const defaultInputId = useBaseUiId();
  const labelableId = useLabelableId();
  const inputId = () => (range() ? defaultInputId() : labelableId());

  const thumbMetadata = createMemo(() => ({
    inputId: inputId(),
  }));

  const { ref: listItemRef, index: compositeIndex } = useCompositeListItem<ThumbMetadata>({
    get metadata() {
      return thumbMetadata();
    },
  });

  const index = () => (!range() ? 0 : (componentProps.index ?? compositeIndex()));
  const last = () => index() === sliderValues().length - 1;
  const thumbValue = () => sliderValues()[index()];
  const thumbValuePercent = () => valueToPercent(thumbValue(), state.min, state.max);

  const [positionPercent, setPositionPercent] = signal<number | undefined>(undefined);
  // React-only: useIsHydrating.
  const isHydrating = false;

  const safeLastUsedThumbIndex = () => {
    const lastUsedThumbIndex = rootContext.lastUsedThumbIndex;
    return lastUsedThumbIndex >= 0 && lastUsedThumbIndex < sliderValues().length
      ? lastUsedThumbIndex
      : -1;
  };

  // The last position and indicator edge applied, including updates that haven't rendered yet.
  const appliedInsetRef = { current: [undefined, -1] as [number | undefined, number] };

  const getInsetPosition = (sync?: boolean) =>
    untrack(() => {
      const control = controlRef.current;
      const thumb = thumbRef.current;
      if (!control || !thumb) {
        return;
      }

      const thumbRect = thumb.getBoundingClientRect();
      const controlRect = control.getBoundingClientRect();

      const side = vertical() ? 'height' : 'width';

      // A hidden control measures 0, so keep the last position until it can be measured again.
      if (!controlRect[side]) {
        return;
      }

      // the total travel distance adjusted to account for the thumb size
      const controlSize = controlRect[side] - thumbRect[side];
      // px distance from the starting edge (inline-start or bottom) to the thumb center
      const thumbOffsetFromControlEdge =
        thumbRect[side] / 2 + (controlSize * thumbValuePercent()) / 100;
      const nextPositionPercent = (thumbOffsetFromControlEdge / controlRect[side]) * 100;
      // `min === max` has no valid position, which hides the thumb.
      const nextInsetPosition = Number.isFinite(nextPositionPercent)
        ? nextPositionPercent
        : undefined;

      // The indicator edge this thumb drives: 0 = start, 1 = end, -1 = none.
      let indicatorEdge = -1;
      if (index() === 0) {
        indicatorEdge = 0;
      } else if (last()) {
        indicatorEdge = 1;
      }

      const [appliedPosition, appliedEdge] = appliedInsetRef.current;
      if (nextInsetPosition === appliedPosition && indicatorEdge === appliedEdge) {
        return;
      }

      appliedInsetRef.current = [nextInsetPosition, indicatorEdge];

      const update = () => {
        setPositionPercent(nextInsetPosition);

        if (indicatorEdge === 0) {
          setIndicatorPosition((prevPosition) => [nextInsetPosition, prevPosition[1]]);
        } else if (indicatorEdge === 1) {
          setIndicatorPosition((prevPosition) => [prevPosition[0], nextInsetPosition]);
        }
      };

      if (sync) {
        // Solid: `ReactDOM.flushSync(update)`.
        update();
        flush();
      } else {
        update();
      }
    });

  createEffect(
    () => [rootContext.inset, thumbValuePercent(), index(), last()] as const,
    ([inset]) => {
      if (inset) {
        getInsetPosition();
      }
    },
    // `index` and `last` decide which indicator edge this thumb drives.
  );

  createEffect(
    () => rootContext.inset,
    (inset) => {
      if (!inset) {
        return undefined;
      }

      let resizeObserver: ResizeObserver | undefined;
      let cancelled = false;

      // The control's ref attaches after this descendant's layout effect runs.
      queueMicrotask(() => {
        const control = controlRef.current;
        const thumb = thumbRef.current;

        if (cancelled || !control || !thumb) {
          return;
        }

        const ResizeObserverCtor = ownerWindow(control).ResizeObserver;
        if (typeof ResizeObserverCtor === 'function') {
          // Observer callbacks run before paint; flush so a resize never paints a stale position.
          resizeObserver = new ResizeObserverCtor(() => getInsetPosition(true));
          resizeObserver.observe(control);
          resizeObserver.observe(thumb);
        }

        // Still before the first paint, so flush to avoid a frame with the thumb hidden.
        // The observer exists first, so an unmount during this flush disconnects it.
        getInsetPosition(true);
      });

      return () => {
        cancelled = true;
        resizeObserver?.disconnect();
      };
    },
  );

  const thumbStyle = (): JSX.CSSProperties => {
    const inset = rootContext.inset;
    const isVertical = vertical();
    const percent = thumbValuePercent();
    const startEdge = isVertical ? 'bottom' : 'inset-inline-start';
    const crossOffsetProperty = isVertical ? 'left' : 'top';

    let zIndex: number | undefined;
    if (state.activeThumbIndex === index()) {
      zIndex = range() ? 2 : 1;
    } else if (range() && safeLastUsedThumbIndex() === index()) {
      zIndex = 1;
    }

    if (!inset && !Number.isFinite(percent)) {
      return visuallyHidden;
    }

    const position = positionPercent();
    return {
      position: 'absolute',
      [startEdge]: inset ? 'var(--position)' : `${percent}%`,
      [crossOffsetProperty]: '50%',
      translate: `${(isVertical || !rtl() ? -1 : 1) * 50}% ${(isVertical ? 1 : -1) * 50}%`,
      'z-index': zIndex === undefined ? undefined : String(zIndex),
      ...(inset && {
        '--position': `${position ?? 0}%`,
        visibility:
          (rootContext.renderBeforeHydration && isHydrating) || position === undefined
            ? 'hidden'
            : undefined,
      }),
    };
  };

  const cssWritingMode = () => {
    if (vertical()) {
      return rtl() ? 'vertical-rl' : 'vertical-lr';
    }
    return undefined;
  };

  const ariaLabel = () =>
    typeof componentProps.getAriaLabel === 'function'
      ? componentProps.getAriaLabel(index())
      : componentProps['aria-label'];

  const ariaValueText = () => {
    const getAriaValueText = componentProps.getAriaValueText;
    return typeof getAriaValueText === 'function'
      ? getAriaValueText(
          formatNumber(thumbValue(), formatLocale(), rootContext.format),
          thumbValue(),
          index(),
        )
      : (componentProps['aria-valuetext'] ??
          getDefaultAriaValueText(sliderValues(), index(), rootContext.format, formatLocale()));
  };

  // Solid: React's `onChange` (see the header).
  function handleChange(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const nextValue = input.valueAsNumber;
    const currentValue = untrack(thumbValue);
    input.value = currentValue == null ? '' : String(currentValue);
    handleInputChange(nextValue, untrack(index), event);
  }

  function handleFocus(event: FocusEvent) {
    const isRestoringFocusVisible = restoringFocusVisibleRef.current;
    restoringFocusVisibleRef.current = false;
    setActive(untrack(index));
    setFocused(true);

    if (isRestoringFocusVisible) {
      event.stopPropagation();
    }
  }

  function handleBlur(event: FocusEvent) {
    if (restoringFocusVisibleRef.current) {
      event.stopPropagation();
      return;
    }

    setActive(-1);

    // Keep field-level blur logic from running while focus moves to another thumb
    // of the same slider, so validation doesn't commit mid-interaction.
    if (thumbRefs.current.some((thumb) => contains(thumb, event.relatedTarget as Element))) {
      return;
    }

    setTouched(true);
    setFocused(false);

    untrack(() => {
      if (fieldRootContext.validationMode === 'onBlur') {
        validation.commit(
          getSliderValue(
            thumbValue(),
            index(),
            state.min,
            state.max,
            rootContext.isArrayValue,
            sliderValues(),
          ),
        );
      }
    });
  }

  function handleKeyDown(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    const { key } = event;

    if (event.defaultPrevented || !ALL_KEYS.has(key)) {
      return;
    }

    if (COMPOSITE_KEYS.has(key)) {
      event.stopPropagation();
    }

    untrack(() => {
      const values = sliderValues();
      const currentIndex = index();
      const { min, max, step, minStepsBetweenValues } = state;

      let newValue: number;
      if (key === END) {
        newValue =
          range() && Number.isFinite(values[currentIndex + 1])
            ? values[currentIndex + 1] - step * minStepsBetweenValues
            : max;
      } else if (key === HOME) {
        newValue =
          range() && Number.isFinite(values[currentIndex - 1])
            ? values[currentIndex - 1] + step * minStepsBetweenValues
            : min;
      } else {
        // The remaining keys are the arrow and page keys.
        const forward =
          key === ARROW_UP || key === PAGE_UP || key === (rtl() ? ARROW_LEFT : ARROW_RIGHT);
        newValue = getNewValue(
          roundValueToStep(thumbValue(), step, min),
          event.shiftKey || key === PAGE_UP || key === PAGE_DOWN
            ? rootContext.largeStep
            : step,
          forward ? 1 : -1,
          min,
          max,
        );
      }

      const input = event.currentTarget as HTMLInputElement;

      if (!matchesFocusVisible(input)) {
        restoringFocusVisibleRef.current = true;
        input.blur();
        input.focus({
          preventScroll: true,
          // Show `:focus-visible` after keyboard interaction, even if the
          // thumb was previously focused by a pointer.
          focusVisible: true,
        } as FocusOptions);
      }

      handleInputChange(newValue, currentIndex, event);
    });
    event.preventDefault();
  }

  // The user's input handlers run first and can skip the thumb's with `preventBaseUIHandler()`,
  // as `mergeProps` chains them. The synthetic blur/focus dispatched while restoring
  // `:focus-visible` is internal and must not be forwarded to the user's handlers.
  const onInputFocus = (nativeEvent: FocusEvent) => {
    const event = makeEventPreventable(nativeEvent as ThumbInputEvent<FocusEvent>);
    if (!restoringFocusVisibleRef.current) {
      componentProps.onFocus?.(event);
    }
    if (!event.baseUIHandlerPrevented) {
      handleFocus(event);
    }
  };
  const onInputBlur = (nativeEvent: FocusEvent) => {
    const event = makeEventPreventable(nativeEvent as ThumbInputEvent<FocusEvent>);
    if (!restoringFocusVisibleRef.current) {
      componentProps.onBlur?.(event);
    }
    if (!event.baseUIHandlerPrevented) {
      handleBlur(event);
    }
  };
  const onInputKeyDown = (nativeEvent: KeyboardEvent) => {
    const event = makeEventPreventable(nativeEvent as ThumbInputEvent<KeyboardEvent>);
    componentProps.onKeyDown?.(event);
    if (!event.baseUIHandlerPrevented) {
      handleKeyDown(event);
    }
  };

  // Upstream merges `getValidationProps` into the input props; only its `aria-describedby` and
  // `aria-invalid` reach the input.
  const describedProps = validation.getValidationProps(disabled, {
    get 'aria-describedby'() {
      return componentProps['aria-describedby'];
    },
  } as HTMLProps);

  const mergedInputRef = useMergedRefs<HTMLInputElement>(
    inputRef,
    validation.inputRef,
    untrack(() => componentProps.inputRef),
  );
  // Solid: React calls the ref with `null` on unmount, which clears `validation.inputRef`
  // (outside a Field, the module-level default every control shares). Solid never does.
  onCleanup(() => {
    (mergedInputRef as ((instance: HTMLInputElement | null) => void) | null)?.(null);
  });

  // Solid: a plain object of getters (cheaper than a `merge` view over the root's state).
  const thumbState: SliderThumbState = {
    get touched() {
      return state.touched;
    },
    get dirty() {
      return state.dirty;
    },
    get valid() {
      return state.valid;
    },
    get filled() {
      return state.filled;
    },
    get focused() {
      return state.focused;
    },
    get activeThumbIndex() {
      return state.activeThumbIndex;
    },
    get disabled() {
      return disabled();
    },
    get dragging() {
      return state.dragging;
    },
    get orientation() {
      return state.orientation;
    },
    get max() {
      return state.max;
    },
    get min() {
      return state.min;
    },
    get minStepsBetweenValues() {
      return state.minStepsBetweenValues;
    },
    get step() {
      return state.step;
    },
    get values() {
      return state.values;
    },
  };

  const inputStyle = () => {
    const writingMode = cssWritingMode();
    return writingMode ? `${INPUT_CSS};writing-mode:${writingMode}` : INPUT_CSS;
  };

  const renderInput = () => {
    return (
      <input
        type="range"
        aria-label={ariaLabel()}
        aria-labelledby={
          componentProps['aria-labelledby'] ?? (ariaLabel() == null ? rootContext.labelId : undefined)
        }
        aria-describedby={describedProps['aria-describedby']}
        aria-invalid={ariaValue(describedProps['aria-invalid'])}
        aria-orientation={state.orientation}
        aria-valuenow={thumbValue()}
        aria-valuetext={ariaValueText()}
        disabled={disabled()}
        form={rootContext.form}
        id={inputId()}
        max={state.max}
        min={state.min}
        name={rootContext.name}
        step={state.step}
        style={inputStyle()}
        tabindex={componentProps.tabindex}
        value={thumbValue() ?? ''}
        ref={mergedInputRef ?? undefined}
        onInput={handleChange}
        onChange={handleChange}
        onFocus={onInputFocus}
        onBlur={onInputBlur}
        onKeyDown={onInputKeyDown}
      />
    );
  };

  const handlePointerDown = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    // Keep disabled thumbs from writing transient pointer state.
    if (untrack(disabled)) {
      return;
    }

    const isVertical = untrack(vertical);
    pressedThumbIndexRef.current = untrack(index);
    pressedThumbCenterOffsetRef.current =
      (isVertical ? event.clientY : event.clientX) -
      getMidpoint(event.currentTarget, isVertical);
  };

  // Solid-only: see the header.
  const otherKeys = getOtherPropKeys(componentProps, THUMB_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined
  ) {
    const ref = useMergedRefs<HTMLElement>(
      untrack(() => componentProps.ref) as any,
      listItemRef as any,
      thumbRef,
    );
    // The user's handler runs first and can skip the thumb's with `preventBaseUIHandler()`, as
    // `mergeProps` chains them.
    const onPointerDown = (nativeEvent: PointerEvent) => {
      const event = makeEventPreventable(
        nativeEvent as BaseUIEvent<PointerEvent> & { currentTarget: HTMLElement },
      );
      (componentProps as Record<string, any>).onPointerDown?.(event);
      if (!event.baseUIHandlerPrevented) {
        handlePointerDown(event);
      }
    };
    const style = () => {
      const userStyle = resolveStyle(componentProps.style as any, thumbState);
      // The user's style is merged over the thumb's, as `mergeProps` does.
      return userStyle == null
        ? thumbStyle()
        : mergeProps<{ style: any }>({ style: thumbStyle() }, { style: userStyle }).style;
    };
    const valid = () => thumbState.valid;
    const element = (
      <div
        id={id()}
        data-index={index()}
        data-disabled={thumbState.disabled ? '' : undefined}
        data-touched={thumbState.touched ? '' : undefined}
        data-dirty={thumbState.dirty ? '' : undefined}
        data-valid={valid() === true ? '' : undefined}
        data-invalid={valid() === false ? '' : undefined}
        data-filled={thumbState.filled ? '' : undefined}
        data-focused={thumbState.focused ? '' : undefined}
        data-dragging={thumbState.dragging ? '' : undefined}
        data-orientation={thumbState.orientation}
        class={resolveClassName(componentProps.class as any, thumbState)}
        style={style()}
        ref={ref ?? undefined}
        onPointerDown={onPointerDown}
      >
        {componentProps.children}
        {renderInput()}
      </div>
    ) as HTMLDivElement;
    spreadOtherProps(element, componentProps, otherKeys, THUMB_DIRECT_PROPS);
    return element;
  }

  return useRenderElement('div', componentProps, {
    state: thumbState,
    ref: [listItemRef, thumbRef],
    props: [
      {
        get [SliderThumbDataAttributes.index as string]() {
          return index();
        },
        children: (
          <>
            {componentProps.children}
            {renderInput()}
            {/* React-only: the prehydration script rendered with the last `edge` thumb. */}
          </>
        ),
        get id() {
          return id();
        },
        onPointerDown: handlePointerDown,
        get style() {
          return thumbStyle();
        },
      },
      getElementProps(),
    ],
    stateAttributesMapping: sliderStateAttributesMapping,
  });
}

const THUMB_DIRECT_PROPS = createDirectProps(
  [
    'render',
    'children',
    'class',
    'aria-describedby',
    'aria-label',
    'aria-labelledby',
    'aria-valuetext',
    'disabled',
    'getAriaLabel',
    'getAriaValueText',
    'id',
    'index',
    'inputRef',
    'onBlur',
    'onFocus',
    'onKeyDown',
    'tabindex',
    'style',
    'ref',
    // Chained with the thumb's handler, as the merged path does.
    'onPointerDown',
  ],
  [
    'data-index',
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

export interface ThumbMetadata {
  inputId: string | undefined;
}

export interface SliderThumbState extends SliderRootState {}

export interface SliderThumbProps extends Omit<
  BaseUIComponentProps<'div', SliderThumbState>,
  'onBlur' | 'onFocus' | 'onKeyDown'
> {
  /**
   * Whether the thumb should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * A string value forwarded to the [`aria-valuetext`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-valuetext) attribute of the `input`.
   * Ignored when `getAriaValueText` is provided.
   */
  'aria-valuetext'?: string | undefined;
  /**
   * A function which returns a string value for the [`aria-label`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-label) attribute of the `input`.
   */
  getAriaLabel?: ((index: number) => string) | null | undefined;
  /**
   * A function which returns a string value for the [`aria-valuetext`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-valuetext) attribute of the `input`.
   * This is important for screen reader users.
   */
  getAriaValueText?:
    ((formattedValue: string, value: number, index: number) => string) | null | undefined;
  /**
   * The index of the thumb which corresponds to the index of its value in the
   * `value` or `defaultValue` array.
   * This prop is required to support server-side rendering for range sliders
   * with multiple thumbs.
   * @example
   * ```tsx
   * <Slider.Root value={[10, 20]}>
   *   <Slider.Thumb index={0} />
   *   <Slider.Thumb index={1} />
   * </Slider.Root>
   * ```
   */
  index?: number | undefined;
  /**
   * A ref to access the nested input element.
   */
  inputRef?: ((instance: HTMLInputElement) => void) | { current: HTMLInputElement | null } | undefined;
  /**
   * A blur handler forwarded to the `input`.
   */
  onBlur?: InputEventHandler<FocusEvent> | undefined;
  /**
   * A focus handler forwarded to the `input`.
   */
  onFocus?: InputEventHandler<FocusEvent> | undefined;
  /**
   * A keydown handler forwarded to the `input`.
   */
  onKeyDown?: InputEventHandler<KeyboardEvent> | undefined;
  /**
   * Optional tab index attribute forwarded to the `input`.
   */
  tabindex?: number | undefined;
}

export namespace SliderThumb {
  export type State = SliderThumbState;
  export type Props = SliderThumbProps;
}
