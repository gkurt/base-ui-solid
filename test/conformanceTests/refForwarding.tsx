// Port of packages/react/test/conformanceTests/refForwarding.tsx
//
// Solid: `React.createRef()` becomes a `{ current }` object; a callback ref is checked too, since
// both are accepted.
import { expect, describe } from 'vitest';
import type {
  ConformanceElement,
  BaseUiConformanceTestsOptions,
} from '../describeConformance';
import { cloneElement, conformanceIt, throwMissingPropError } from './utils';

export function testRefForwarding(
  element: ConformanceElement,
  getOptions: () => BaseUiConformanceTestsOptions,
) {
  describe('ref', () => {
    const it = conformanceIt(getOptions, 'refForwarding');

    it('attaches the ref', async () => {
      const { render, refInstanceof } = getOptions();

      if (!render) {
        throwMissingPropError('render');
      }

      const ref = { current: null as unknown };
      await render(cloneElement(element, { ref }));

      expect(ref.current).toBeInstanceOf(refInstanceof);
    });

    it('attaches a callback ref', async () => {
      const { render, refInstanceof } = getOptions();

      let instance: unknown = null;
      await render(
        cloneElement(element, {
          ref: (el: unknown) => {
            instance = el;
          },
        }),
      );

      expect(instance).toBeInstanceOf(refInstanceof);
    });
  });
}
