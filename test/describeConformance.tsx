// Port of packages/react/test/describeConformance.tsx
//
// Solid deviations:
// - The minimal element is a component, `(props) => <Part {...defaults} {...props} />`, since a
//   Solid JSX element is created eagerly and can't be cloned with extra props.
// - `render(node)` receives the element as an accessor; wrap it as `{node()}` so the part is
//   created inside the wrapper's tree (and sees its contexts). It renders with `test-utils`'s
//   synchronous `render(() => ...)`.
// - `className` is `class` (string or state callback); `render` is a tag name or a
//   `(props, state) => JSX` function. React-element `render` cases become tag-name cases or are
//   dropped (see each suite's header).
// - `skip` (MUI's `ConformanceOptions.skip`, which upstream's explicit interface leaves out) lists
//   suites (`'propForwarding'`, `'refForwarding'`, `'renderProp'`, `'className'`) or individual case
//   titles that a part can't pass. Skipped cases stay visible as `it.skip`; every call site that
//   uses it comments why.
// - `createDescribe` from `@mui/internal-test-utils` is replaced by a plain `describe` with the
//   same title plus `.skip` / `.only`.
import { describe } from 'vitest';
import type { Component } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { testPropForwarding } from './conformanceTests/propForwarding';
import { testRefForwarding } from './conformanceTests/refForwarding';
import { testRenderProp } from './conformanceTests/renderProp';
import { testClassName } from './conformanceTests/className';

export type ConformantComponentProps = {
  render?: string | ((props: Record<string, any>, state: any) => JSX.Element);
  ref?: ((instance: any) => void) | { current: any };
  'data-testid'?: string;
  class?: string | ((state: any) => string | undefined);
  style?: JSX.CSSProperties | ((state: any) => JSX.CSSProperties | undefined);
  nativeButton?: boolean;
  [key: string]: any;
};

/** Solid: the minimal element, as a component that forwards its props to the part. */
export type ConformanceElement = Component<any>;

export type ConformanceSuiteName = 'propForwarding' | 'refForwarding' | 'renderProp' | 'className';

/**
 * Options read by the Base UI conformance suites.
 * Declared explicitly (rather than derived from MUI's `ConformanceOptions`) so options that no
 * suite reads fail typechecking instead of silently doing nothing.
 */
export interface BaseUiConformanceTestsOptions {
  /**
   * Solid: receives the element as an accessor; render it as `{node()}`.
   */
  render: (node: () => JSX.Element) => unknown;
  /**
   * The constructor the forwarded ref is expected to be an instance of.
   */
  refInstanceof: abstract new (...args: any[]) => unknown;
  /**
   * The element the render-prop and prop-forwarding tests render in place of the default one.
   * Rendering a `button` also sets `nativeButton` on components that accept it, and for those
   * components the tests run again with a `div` and `nativeButton={false}`.
   * @default 'div'
   */
  testRenderPropWith?: keyof JSX.IntrinsicElements;
  /**
   * Whether the component accepts the `nativeButton` prop.
   */
  button?: boolean;
  /**
   * Whether the component is allowed to be wrapped by an extra element for testing.
   * @default true
   */
  wrappingAllowed?: boolean;
  /**
   * Solid: suites or case titles to skip (see the header).
   */
  skip?: Array<ConformanceSuiteName | (string & {})>;
}

function describeConformanceFn(
  minimalElement: ConformanceElement,
  getOptions: () => BaseUiConformanceTestsOptions,
) {
  testPropForwarding(minimalElement, getOptions);
  testRefForwarding(minimalElement, getOptions);
  testRenderProp(minimalElement, getOptions);
  testClassName(minimalElement, getOptions);

  const { button = false, testRenderPropWith } = getOptions();
  if (button && testRenderPropWith === 'button') {
    // Button parts also support rendering a non-button element with `nativeButton={false}`.
    describe('with a non-native button', () => {
      const getNonNativeOptions = (): BaseUiConformanceTestsOptions => ({
        ...getOptions(),
        testRenderPropWith: 'div',
      });
      testPropForwarding(minimalElement, getNonNativeOptions);
      testRenderProp(minimalElement, getNonNativeOptions);
    });
  }
}

const TITLE = 'Base UI component API';

type DescribeConformance = typeof describeConformanceFn & {
  skip: typeof describeConformanceFn;
  only: typeof describeConformanceFn;
};

export const describeConformance: DescribeConformance = Object.assign(
  (element: ConformanceElement, getOptions: () => BaseUiConformanceTestsOptions) =>
    describe(TITLE, () => describeConformanceFn(element, getOptions)),
  {
    skip: (element: ConformanceElement, getOptions: () => BaseUiConformanceTestsOptions) =>
      describe.skip(TITLE, () => describeConformanceFn(element, getOptions)),
    only: (element: ConformanceElement, getOptions: () => BaseUiConformanceTestsOptions) =>
      describe.only(TITLE, () => describeConformanceFn(element, getOptions)),
  },
);
