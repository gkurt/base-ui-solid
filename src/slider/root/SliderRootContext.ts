// Port of packages/react/src/slider/root/SliderRootContext.ts
// Solid: the context value is a static object with getters (see PORTING.md); the default is `null`
// because reading a context whose default is `undefined` throws outside a provider.
import { createContext, useContext } from 'solid-js';
import type { CompositeMetadata } from '../../internals/composite/list/CompositeList';
import type { UseFieldValidationReturnValue } from '../../field/root/useFieldValidation';
import type { ThumbMetadata } from '../thumb/SliderThumb';
import type { SliderRoot, SliderRootState } from './SliderRoot';

type SetStateAction<T> = T | ((prev: T) => T);

export interface SliderRootContext {
  /**
   * The index of the most recently interacted thumb.
   */
  lastUsedThumbIndex: number;
  controlRef: { current: HTMLElement | null };
  validation: UseFieldValidationReturnValue;
  /**
   * Options to format the value.
   */
  format: Intl.NumberFormatOptions | undefined;
  handleInputChange: (valueInput: number, index: number, event: KeyboardEvent | Event) => void;
  indicatorPosition: (number | undefined)[];
  inset: boolean;
  /**
   * Whether the slider value is an array, including single-thumb arrays.
   */
  isArrayValue: boolean;
  labelId?: string | undefined;
  rootLabelId?: string | undefined;
  /**
   * The large step value of the slider when incrementing or decrementing while the shift key is held,
   * or when using Page-Up or Page-Down keys. Snaps to multiples of this value.
   * @default 10
   */
  largeStep: number;
  lastChangeReasonRef: { current: SliderRoot.ChangeEventReason };
  /**
   * The locale used by `Intl.NumberFormat` when formatting the value.
   * Defaults to the user's runtime locale.
   */
  locale?: Intl.LocalesArgument | undefined;
  form: string | undefined;
  name: string | undefined;
  /**
   * Function to be called when drag ends and the pointer is released.
   */
  onValueCommitted: (
    newValue: number | readonly number[],
    data: SliderRoot.CommitEventDetails,
  ) => void;
  pressedThumbCenterOffsetRef: { current: number | null };
  pressedThumbIndexRef: { current: number };
  renderBeforeHydration: boolean;
  registerFieldControlRef: ((element: Element) => void) | null;
  setActive: (index: number) => void;
  setDragging: (value: SetStateAction<boolean>) => void;
  setIndicatorPosition: (value: SetStateAction<(number | undefined)[]>) => void;
  setLabelId: (value: SetStateAction<string | undefined>) => void;
  /**
   * Applies a new value through `onValueChange` for keyboard, input, track-press,
   * and drag interactions. Returns `true` when the value was applied, or `false`
   * when it was invalid (NaN), unchanged, or the change was canceled.
   */
  setValue: (newValue: number | number[], details: SliderRoot.ChangeEventDetails) => boolean;
  /**
   * The root state. Parts read `disabled`, `dragging`, `max`, `min`, `minStepsBetweenValues`,
   * `orientation`, `step`, `values` and `activeThumbIndex` from here.
   */
  state: SliderRootState;
  thumbCollisionBehavior: 'push' | 'swap' | 'none';
  thumbMap: Map<Node, CompositeMetadata<ThumbMetadata>>;
  thumbRefs: { current: (HTMLElement | null)[] };
}

export const SliderRootContext = createContext<SliderRootContext | null>(null);

export function useSliderRootContext() {
  const context = useContext(SliderRootContext) ?? undefined;
  if (context === undefined) {
    throw new Error(
      'SliderRootContext is missing. Slider parts must be placed within <Slider.Root>.',
    );
  }
  return context;
}
