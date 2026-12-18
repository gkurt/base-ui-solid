// Port of packages/react/src/utils/resolveStyle.ts
import type { JSX } from '@solidjs/web';

/**
 * If the provided style is not a function, it will be returned as is.
 * Otherwise, the function will call the style function with the state as the first argument.
 *
 * @param style
 * @param state
 */
export function resolveStyle<State>(
  style:
    | JSX.CSSProperties
    | string
    | ((state: State) => JSX.CSSProperties | string | undefined)
    | undefined,
  state: State,
) {
  return typeof style === 'function' ? style(state) : style;
}
