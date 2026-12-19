// Port of packages/react/test/conformanceTests/className.tsx
//
// Solid: `className` is `class`. The state-callback case stands in for renderProp's
// 'should merge the rendering element resolved className...' case, whose React-element half has no
// counterpart (see renderProp.tsx).
import { expect, describe } from 'vitest';
import { screen } from 'test-utils';
import type {
  ConformanceElement,
  BaseUiConformanceTestsOptions,
} from '../describeConformance';
import { cloneElement, conformanceIt, throwMissingPropError } from './utils';

export function testClassName(
  element: ConformanceElement,
  getOptions: () => BaseUiConformanceTestsOptions,
) {
  describe('prop: className', () => {
    const { render } = getOptions();
    const it = conformanceIt(getOptions, 'className');

    if (!render) {
      throwMissingPropError('render');
    }

    it('should apply the className to the root element when passed as a string', async () => {
      await render(cloneElement(element, { class: 'test-class', 'data-testid': 'root' }));
      expect(screen.getByTestId('root')).toHaveClass('test-class');
    });

    it('should apply the className to the root element when passed as a function', async () => {
      const received: unknown[] = [];
      await render(
        cloneElement(element, {
          class: (state: unknown) => {
            received.push(state);
            return 'conditional-component-classname';
          },
          'data-testid': 'root',
        }),
      );
      expect(screen.getByTestId('root')).toHaveClass('conditional-component-classname');
      expect(received.length).toBeGreaterThan(0);
      expect(typeof received[0]).toBe('object');
    });
  });
}
