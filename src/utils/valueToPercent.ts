// Port of packages/react/src/utils/valueToPercent.ts (verbatim)
export function valueToPercent(value: number, min: number, max: number) {
  return ((value - min) * 100) / (max - min);
}
