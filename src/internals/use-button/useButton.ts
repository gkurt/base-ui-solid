// Port of packages/react/src/internals/use-button/useButton.ts
// Solid: `parameters` fields are read lazily (getters), so the hook follows prop changes without
// re-running. `getButtonProps` is called once and returns live props built with `mergeProps`;
// the external handlers are read when the event fires. Events are native DOM events.
import { createEffect, omit, untrack } from 'solid-js';
import { isHTMLElement } from '@floating-ui/utils/dom';
import { error } from '../../base-utils/error';
import { makeEventPreventable, mergeProps } from '../../merge-props';
import { useCompositeRootContext } from '../composite/root/CompositeRootContext';
import type { BaseUIEvent, HTMLProps } from '../types';
import { useFocusableWhenDisabled } from '../../utils/useFocusableWhenDisabled';
import { isEventFromCurrentTarget } from '../../utils/popups/element';
import { dispatchClickWithModifiers } from '../../utils/dispatchClickWithModifiers';

export function useButton(parameters: UseButtonParameters = {}): UseButtonReturnValue {
  const disabled = () => parameters.disabled ?? false;
  const tabIndex = () => parameters.tabIndex ?? 0;
  const isNativeButton = () => parameters.native ?? true;

  const elementRef = { current: null as HTMLElement | null };

  const compositeRootContext = useCompositeRootContext(true);
  const isCompositeItem = () => parameters.composite ?? compositeRootContext !== undefined;

  const { props: focusableWhenDisabledProps } = useFocusableWhenDisabled({
    get focusableWhenDisabled() {
      return parameters.focusableWhenDisabled;
    },
    get disabledKeys() {
      return parameters.disabledKeys;
    },
    get disabled() {
      return disabled();
    },
    get composite() {
      return isCompositeItem();
    },
    get tabIndex() {
      return tabIndex();
    },
    get isNativeButton() {
      return isNativeButton();
    },
  });

  if (process.env.NODE_ENV !== 'production') {
    createEffect(
      () => isNativeButton(),
      (isNative) => {
        if (!elementRef.current) {
          return;
        }

        const isButtonTag = isButtonElement(elementRef.current);

        // React-only: SafeReact.captureOwnerStack (no owner stacks in Solid).
        if (isNative) {
          if (!isButtonTag) {
            const message =
              'A component that acts as a button expected a native <button> because the ' +
              '`nativeButton` prop is true. Rendering a non-<button> removes native button ' +
              'semantics, which can impact forms and accessibility. Use a real <button> in the ' +
              '`render` prop, or set `nativeButton` to `false`.';
            error(message);
          }
        } else if (isButtonTag) {
          const message =
            'A component that acts as a button expected a non-<button> because the `nativeButton` ' +
            'prop is false. Rendering a <button> keeps native behavior while Base UI applies ' +
            'non-native attributes and handlers, which can add unintended extra attributes (such ' +
            'as `role` or `aria-disabled`). Use a non-<button> in the `render` prop, or set ' +
            '`nativeButton` to `true`.';
          error(message);
        }
      },
    );
  }

  // handles a disabled composite button rendering another button, e.g.
  // <Toolbar.Button disabled render={<Menu.Trigger />} />
  // the `disabled` prop needs to pass through 2 `useButton`s then finally
  // delete the `disabled` attribute from DOM
  const updateDisabled = () => {
    const element = elementRef.current;

    if (!isButtonElement(element)) {
      return;
    }

    if (
      isCompositeItem() &&
      disabled() &&
      focusableWhenDisabledProps.disabled === undefined &&
      element.disabled
    ) {
      element.disabled = false;
    }
  };

  // Solid: a button that is not a composite item (no composite root and no `composite`
  // parameter) never needs the fix-up, so the effect is not created.
  if (compositeRootContext !== undefined || 'composite' in parameters) {
    createEffect(
      () => [disabled(), focusableWhenDisabledProps.disabled, isCompositeItem()],
      // Apply phase: read the inputs untracked (STRICT_READ_UNTRACKED).
      () => untrack(updateDisabled),
    );
  }

  // Solid-only: the button's event handlers as a plain object, so a component that binds its
  // element's props directly can use them without the `omit`/`mergeProps` views of
  // `getButtonProps`. The handlers are read from `externalProps` when the event fires.
  const getButtonEventHandlers = (externalProps: ButtonEventHandlers = {}) => ({
    onClick(event: MouseEvent) {
      if (disabled()) {
        if (isEventFromCurrentTarget(event)) {
          event.preventDefault();
        }
        return;
      }
      externalProps.onClick?.(event);
    },
    onMouseDown(event: MouseEvent) {
      if (!disabled()) {
        externalProps.onMouseDown?.(event);
      }
    },
    onKeyDown(event: BaseUIEvent<KeyboardEvent>) {
      if (disabled()) {
        return;
      }

      makeEventPreventable(event);
      externalProps.onKeyDown?.(event);
      if (event.baseUIHandlerPrevented) {
        return;
      }

      const native = isNativeButton();
      const isComposite = isCompositeItem();
      const isCurrentTarget = event.target === event.currentTarget;
      const currentTarget = event.currentTarget as Element;
      const isButton = isButtonElement(currentTarget);
      const isLink = !native && isValidLinkElement(currentTarget);
      const isEnterKey = event.key === 'Enter';
      const isSpaceKey = event.key === ' ';
      const role = currentTarget.getAttribute('role');
      const isTextNavigationRole =
        role?.startsWith('menuitem') || role === 'option' || role === 'gridcell';

      if (isCurrentTarget && isComposite && isSpaceKey) {
        if (event.defaultPrevented && isTextNavigationRole) {
          return;
        }

        event.preventDefault();

        // Only a native-mode item that isn't a real <button> is excluded.
        if (!native || isButton) {
          event.preventBaseUIHandler();
          dispatchClickWithModifiers(currentTarget, event);
        }

        return;
      }

      // Keyboard accessibility for native and non-native elements.
      if (native || !isCurrentTarget || isLink || (!isSpaceKey && !isEnterKey)) {
        // Space activates links on keyup (`role="button"` semantics, matching the
        // composite path); prevent the page scroll Space would otherwise trigger.
        // Enter is left to the browser's native link activation.
        if (isCurrentTarget && isLink && isSpaceKey) {
          event.preventDefault();
        }
        return;
      }

      // Match native buttons: preventing the keydown's default cancels activation.
      if (event.defaultPrevented) {
        return;
      }

      event.preventDefault();

      if (isEnterKey) {
        event.preventBaseUIHandler();
        dispatchClickWithModifiers(currentTarget, event);
      }
    },
    onKeyUp(event: BaseUIEvent<KeyboardEvent>) {
      if (disabled()) {
        return;
      }

      // calling preventDefault in keyUp on a <button> will not dispatch a click event if Space is pressed
      // https://codesandbox.io/p/sandbox/button-keyup-preventdefault-dn7f0
      makeEventPreventable(event);
      externalProps.onKeyUp?.(event);

      if (
        event.target === event.currentTarget &&
        isNativeButton() &&
        isCompositeItem() &&
        isButtonElement(event.currentTarget as HTMLElement) &&
        event.key === ' '
      ) {
        event.preventDefault();
        return;
      }

      if (event.baseUIHandlerPrevented) {
        return;
      }

      // Keyboard accessibility for non interactive elements.
      // Match native buttons: preventing the keyup's default cancels Space activation.
      // Limitation: unlike a native <button>, a prevented *keydown* cannot cancel the
      // activation — no state is kept between keydown and keyup, so we can't tell
      // whether the keydown was prevented or even happened on this element.
      if (
        event.target === event.currentTarget &&
        !isNativeButton() &&
        !isCompositeItem() &&
        !event.defaultPrevented &&
        event.key === ' '
      ) {
        event.preventBaseUIHandler();
        dispatchClickWithModifiers(event.currentTarget as Element, event);
      }
    },
    onPointerDown(event: PointerEvent) {
      if (disabled()) {
        if (isEventFromCurrentTarget(event)) {
          event.preventDefault();
        }
        return;
      }
      externalProps.onPointerDown?.(event);
    },
  });

  const getButtonProps = (externalProps: GenericButtonProps = {}) => {
    // Solid: the handlers are read from `externalProps` when the event fires, so they stay live.
    const otherExternalProps = omit(
      externalProps,
      'onClick',
      'onMouseDown',
      'onKeyUp',
      'onKeyDown',
      'onPointerDown',
    );

    return mergeProps<HTMLProps>(
      getButtonEventHandlers(externalProps),
      // Solid: read when `getButtonProps` is called, so the result keeps upstream's key set
      // (`type` or `role`, never both): a present-but-undefined key would override props merged
      // to its left.
      untrack(isNativeButton) ? { type: 'button' } : { role: 'button' },
      focusableWhenDisabledProps,
      otherExternalProps,
    );
  };

  const buttonRef = (element: HTMLElement | null) => {
    elementRef.current = element;
    updateDisabled();
  };

  return {
    getButtonProps,
    getButtonEventHandlers,
    focusableWhenDisabledProps,
    buttonRef,
  };
}

function isButtonElement(elem: Element | null): elem is HTMLButtonElement {
  return isHTMLElement(elem) && elem.tagName === 'BUTTON';
}

function isValidLinkElement(elem: Element | null): elem is HTMLAnchorElement {
  return isHTMLElement(elem) && elem.tagName === 'A' && Boolean((elem as HTMLAnchorElement).href);
}

interface GenericButtonProps
  extends Omit<
      HTMLProps,
      | 'onClick'
      | 'onMouseDown'
      | 'onKeyUp'
      | 'onKeyDown'
      | 'onPointerDown'
      | keyof AdditionalButtonProps
    >,
    AdditionalButtonProps {
  // Solid: handlers are plain functions here (Solid's bound `[fn, data]` form is not supported).
  onClick?: ((event: any) => void) | undefined;
  onMouseDown?: ((event: any) => void) | undefined;
  onKeyUp?: ((event: any) => void) | undefined;
  onKeyDown?: ((event: any) => void) | undefined;
  onPointerDown?: ((event: any) => void) | undefined;
}

interface AdditionalButtonProps extends Partial<{
  'aria-disabled': boolean | 'true' | 'false';
  disabled: boolean;
  role: string;
  tabIndex?: number | undefined;
}> {}

export interface UseButtonParameters {
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled?: boolean | undefined;
  /**
   * Whether the button may receive focus even if it is disabled.
   * @default false
   */
  focusableWhenDisabled?: boolean | undefined;
  /** Which keys to prevent by default when the disabled button has focus. */
  disabledKeys?: 'all' | 'activation' | undefined;
  tabIndex?: number | undefined;
  /**
   * Whether the component is being rendered as a native button.
   * @default true
   */
  native?: boolean | undefined;
  /**
   * Whether the button is part of a composite widget.
   * When `true`, keyboard activation for Space occurs on keydown rather than keyup.
   * @default inferred from CompositeRoot context
   */
  composite?: boolean | undefined;
}

export interface UseButtonReturnValue {
  /**
   * Resolver for the button props.
   * @param externalProps additional props for the button
   * @returns props that should be spread on the button
   */
  getButtonProps: (externalProps?: Record<string, any>) => Record<string, any>;
  /**
   * A ref to the button DOM element. This ref should be passed to the rendered element.
   * It is not a part of the props returned by `getButtonProps`.
   */
  buttonRef: (element: HTMLElement | null) => void;
  /**
   * Solid-only: the button's event handlers as a plain object, wrapping `externalProps`' handlers
   * (read when the event fires). For components that bind their element's props directly.
   */
  getButtonEventHandlers: (externalProps?: ButtonEventHandlers) => Required<ButtonEventHandlers>;
  /**
   * Solid-only: the `tabindex`, `aria-disabled`, `disabled` and `onKeyDown` props that
   * `getButtonProps` merges in, for components that bind their element's props directly.
   */
  focusableWhenDisabledProps: {
    'aria-disabled'?: boolean | undefined;
    disabled?: boolean | undefined;
    onKeyDown: (event: KeyboardEvent) => void;
    tabindex?: number | undefined;
  };
}

export interface ButtonEventHandlers {
  onClick?: ((event: any) => void) | undefined;
  onMouseDown?: ((event: any) => void) | undefined;
  onKeyUp?: ((event: any) => void) | undefined;
  onKeyDown?: ((event: any) => void) | undefined;
  onPointerDown?: ((event: any) => void) | undefined;
}

export interface UseButtonState {}
