// Port of packages/react/test/mergeRefs.ts
// Solid refs are callbacks (or a variable the compiler assigns), so there is no `ref.current` branch.
export function mergeRefs<T>(...refs: Array<((value: T | null) => void) | undefined | null>) {
  return (value: T | null) => {
    refs.forEach((ref) => {
      if (typeof ref === 'function') {
        ref(value);
      }
    });
  };
}
