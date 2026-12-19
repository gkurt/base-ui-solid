// Port of packages/react/test/mergeRefs.ts
// `React.Ref<T>` becomes a callback or `{ current }` object.
export function mergeRefs<T>(
  ...refs: Array<
    ((value: T | null) => void) | { current: T | null } | null | undefined
  >
) {
  return (value: T | null) => {
    refs.forEach((ref) => {
      if (typeof ref === 'function') {
        ref(value);
      } else if (ref) {
        ref.current = value;
      }
    });
  };
}
