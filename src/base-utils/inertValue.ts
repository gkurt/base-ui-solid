// Port of packages/utils/src/inertValue.ts
export function inertValue(value?: boolean): boolean | undefined {
  // Solid 2.0: boolean attributes are present or absent.
  return value ? true : undefined;
}
