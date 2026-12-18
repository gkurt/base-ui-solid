import type { JSX } from '@solidjs/web';

export type ClassValue<State> = string | ((state: State) => string | undefined);
export type StyleValue<State> =
  | JSX.CSSProperties
  | string
  | ((state: State) => JSX.CSSProperties | string | undefined);

/**
 * The `render` prop. Solid can't clone elements like React does, so `render` is either
 * an intrinsic tag name or a function receiving the props to spread and the reactive state.
 *
 *   <Switch.Root render={(props, state) => <button {...props} />} />
 *   <Menu.Item render="a" href="/x" />
 */
export type RenderProp<State> = keyof JSX.IntrinsicElements | ((props: Record<string, any>, state: State) => JSX.Element);

type IntrinsicProps<Tag extends keyof JSX.IntrinsicElements> = Omit<JSX.IntrinsicElements[Tag], 'class' | 'style' | 'ref'>;

export type BaseUIComponentProps<Tag extends keyof JSX.IntrinsicElements, State> = IntrinsicProps<Tag> & {
  /** CSS class applied to the element, or a function that returns a class based on the component's state. */
  class?: ClassValue<State>;
  /** Style applied to the element, or a function that returns a style based on the component's state. */
  style?: StyleValue<State>;
  /** Replace the rendered element with a different tag or compose it with your own component. */
  render?: RenderProp<State>;
  ref?: HTMLElement | ((el: HTMLElement) => void);
};

export type Orientation = 'horizontal' | 'vertical';
export type Side = 'top' | 'bottom' | 'left' | 'right' | 'inline-start' | 'inline-end';
export type Align = 'start' | 'center' | 'end';
