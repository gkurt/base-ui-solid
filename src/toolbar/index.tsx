import { createContext, createEffect, createSignal, useContext, type Accessor } from 'solid-js';
import { Separator } from '../separator';
import {
  buttonProps,
  createComposite,
  createStrictContext,
  renderElement,
  useDirection,
  type BaseUIComponentProps,
  type Orientation,
} from '../utils';

export interface ToolbarRootState {
  disabled: boolean;
  orientation: Orientation;
}

interface ToolbarContextValue {
  disabled: Accessor<boolean>;
  orientation: Accessor<Orientation>;
  composite: ReturnType<typeof createComposite>;
}
const [ToolbarProvider, useToolbar] = createStrictContext<ToolbarContextValue>('Toolbar.Root');
const ToolbarGroupContext = createContext<Accessor<boolean>>();

export interface ToolbarRootProps extends BaseUIComponentProps<'div', ToolbarRootState> {
  orientation?: Orientation;
  disabled?: boolean;
  loopFocus?: boolean;
}

/** A container for grouping a set of controls. Renders a `<div>`. */
function ToolbarRoot(props: ToolbarRootProps) {
  const orientation = () => props.orientation ?? 'horizontal';
  const disabled = () => !!props.disabled;
  // Toolbar items with focusableWhenDisabled stay in the tab order, so only skip non-focusable ones.
  const composite = createComposite({
    orientation,
    loop: () => props.loopFocus ?? true,
    direction: useDirection(),
    isDisabled: (el) => (el as HTMLButtonElement).disabled === true,
  });
  const state: ToolbarRootState = {
    get disabled() {
      return disabled();
    },
    get orientation() {
      return orientation();
    },
  };
  return (
    <ToolbarProvider value={{ disabled, orientation, composite }}>
      {renderElement({
        tag: 'div',
        props,
        state,
        omit: ['orientation', 'disabled', 'loopFocus'],
        internal: {
          role: 'toolbar',
          get 'aria-orientation'() {
            return orientation();
          },
          onKeyDown: composite.onKeyDown,
        },
      })}
    </ToolbarProvider>
  );
}

function useItem(ownDisabled: () => boolean | undefined) {
  const ctx = useToolbar();
  const groupDisabled = useContext(ToolbarGroupContext);
  const disabled = () => ctx.disabled() || !!groupDisabled?.() || !!ownDisabled();
  const [el, setEl] = createSignal<HTMLElement>();
  // Register after mount (refs run before the node is connected, and inside a tracking scope).
  createEffect(() => {
    const e = el();
    if (e) ctx.composite.register(e);
  });
  const register = setEl;
  const state: ToolbarRootState & { focusable: boolean } = {
    get disabled() {
      return disabled();
    },
    get orientation() {
      return ctx.orientation();
    },
    focusable: true,
  };
  return { ctx, disabled, register, state, compositeProps: ctx.composite.itemProps(el) };
}

export interface ToolbarButtonProps extends BaseUIComponentProps<'button', ToolbarRootState> {
  disabled?: boolean;
  /** Keep the button focusable (and in arrow-key navigation) while disabled. Defaults to true. */
  focusableWhenDisabled?: boolean;
  nativeButton?: boolean;
}

function ToolbarButton(props: ToolbarButtonProps) {
  const item = useItem(() => props.disabled);
  return renderElement({
    tag: 'button',
    props,
    state: item.state,
    omit: ['disabled', 'focusableWhenDisabled', 'nativeButton'],
    ref: item.register,
    internal: [
      buttonProps({
        disabled: item.disabled,
        native: () => props.nativeButton !== false,
        focusableWhenDisabled: () => props.focusableWhenDisabled ?? true,
      }),
      item.compositeProps,
    ],
  });
}

function ToolbarLink(props: BaseUIComponentProps<'a', { orientation: Orientation }>) {
  const ctx = useToolbar();
  const [el, setEl] = createSignal<HTMLElement>();
  createEffect(() => {
    const e = el();
    if (e) ctx.composite.register(e);
  });
  const state = {
    get orientation() {
      return ctx.orientation();
    },
  };
  return renderElement({
    tag: 'a',
    props,
    state,
    ref: setEl,
    internal: ctx.composite.itemProps(el),
  });
}

export interface ToolbarInputProps extends BaseUIComponentProps<'input', ToolbarRootState> {
  disabled?: boolean;
  focusableWhenDisabled?: boolean;
}

function ToolbarInput(props: ToolbarInputProps) {
  const item = useItem(() => props.disabled);
  return renderElement({
    tag: 'input',
    props,
    state: item.state,
    omit: ['disabled', 'focusableWhenDisabled'],
    ref: item.register,
    internal: [
      item.compositeProps,
      {
        get 'aria-disabled'() {
          return item.disabled() ? 'true' : undefined;
        },
        get readOnly() {
          return item.disabled() || undefined;
        },
        onKeyDown(event: KeyboardEvent) {
          // Let the caret move inside text; only leave the input at its edges.
          const input = event.currentTarget as HTMLInputElement;
          const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
          const atEnd = input.selectionStart === input.value.length;
          if ((event.key === 'ArrowLeft' && !atStart) || (event.key === 'ArrowRight' && !atEnd)) {
            event.stopPropagation();
          }
          if (event.key === 'Home' || event.key === 'End') event.stopPropagation();
        },
      },
    ],
  });
}

export interface ToolbarGroupProps extends BaseUIComponentProps<'div', ToolbarRootState> {
  disabled?: boolean;
}

function ToolbarGroup(props: ToolbarGroupProps) {
  const ctx = useToolbar();
  const disabled = () => ctx.disabled() || !!props.disabled;
  const state: ToolbarRootState = {
    get disabled() {
      return disabled();
    },
    get orientation() {
      return ctx.orientation();
    },
  };
  return (
    <ToolbarGroupContext.Provider value={disabled}>
      {renderElement({ tag: 'div', props, state, omit: ['disabled'], internal: { role: 'group' } })}
    </ToolbarGroupContext.Provider>
  );
}

function ToolbarSeparator(props: Parameters<typeof Separator>[0]) {
  const ctx = useToolbar();
  // A toolbar separator is perpendicular to the toolbar.
  return (
    <Separator
      orientation={ctx.orientation() === 'horizontal' ? 'vertical' : 'horizontal'}
      {...props}
    />
  );
}

export const Toolbar = {
  Root: ToolbarRoot,
  Button: ToolbarButton,
  Link: ToolbarLink,
  Input: ToolbarInput,
  Group: ToolbarGroup,
  Separator: ToolbarSeparator,
};
