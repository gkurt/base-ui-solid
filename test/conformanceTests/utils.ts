// Port of packages/react/test/conformanceTests/utils.ts
//
// Solid: also holds the helpers the suites shared through `@mui/internal-test-utils`
// (`randomStringValue`) and the `skip` handling, which upstream gets from MUI's options.
import { it } from 'vitest';
import { createComponent } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type {
  BaseUiConformanceTestsOptions,
  ConformanceElement,
  ConformanceSuiteName,
} from '../describeConformance';

export function throwMissingPropError(field: string): never {
  throw new Error(`missing "${field}" in options

  > describeConformance(element, () => options)
`);
}

// Port of `randomStringValue` from @mui/internal-test-utils.
export function randomStringValue() {
  return `s${Math.random().toString(36).slice(2)}`;
}

/** Solid: the counterpart of `React.cloneElement(element, props)`. */
export function cloneElement(element: ConformanceElement, props: Record<string, any>) {
  return (): JSX.Element => createComponent(element, props);
}

/** Solid: `it`, or `it.skip` when the suite or the case title is listed in `options.skip`. */
export function conformanceIt(
  getOptions: () => BaseUiConformanceTestsOptions,
  suite: ConformanceSuiteName,
) {
  return (title: string, fn: () => unknown) => {
    const skip = getOptions().skip ?? [];
    const test = skip.includes(suite) || skip.includes(title) ? it.skip : it;
    test(title, fn as () => void);
  };
}
