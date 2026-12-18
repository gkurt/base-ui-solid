// Port of packages/react/src/utils/resolveClassName.ts
// Solid: the prop is `class`; values may be anything Solid's `class` accepts.
/**
 * If the provided className is not a function, it will be returned as is.
 * Otherwise, the function will call the className function with the state as the first argument.
 *
 * @param className
 * @param state
 */
export function resolveClassName<State, ClassValue = string>(
  className: ClassValue | ((state: State) => ClassValue | undefined) | undefined,
  state: State,
): ClassValue | undefined {
  return typeof className === 'function'
    ? (className as (state: State) => ClassValue | undefined)(state)
    : className;
}
