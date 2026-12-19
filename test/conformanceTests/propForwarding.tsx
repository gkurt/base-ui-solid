// Port of packages/react/test/conformanceTests/propForwarding.tsx
//
// Solid: `render` has no React-element form.
// - 'forwards custom props to the customized element defined using JSX' renders `render` as a tag
//   name instead (the element form's counterpart here).
// - 'forwards the custom `style` attribute defined on the render element' is dropped: a tag name
//   carries no props of its own, and in the function form the caller's own spread order decides.
import { expect, describe } from 'vitest';
import { Dynamic } from '@solidjs/web';
import { screen } from 'test-utils';
import { cloneElement, conformanceIt, randomStringValue, throwMissingPropError } from './utils';
import type {
  ConformanceElement,
  BaseUiConformanceTestsOptions,
} from '../describeConformance';

export function testPropForwarding(
  element: ConformanceElement,
  getOptions: () => BaseUiConformanceTestsOptions,
) {
  const { render, testRenderPropWith: Element = 'div', button = false } = getOptions();

  if (!render) {
    throwMissingPropError('render');
  }

  const nativeButton = Element === 'button';

  describe('prop forwarding', () => {
    const it = conformanceIt(getOptions, 'propForwarding');

    it('forwards custom props to the default element', async () => {
      const otherProps = {
        lang: 'fr',
        'data-foobar': randomStringValue(),
      };

      await render(cloneElement(element, { 'data-testid': 'root', ...otherProps }));

      const customRoot = screen.getByTestId('root');
      expect(customRoot).toHaveAttribute('lang', otherProps.lang);
      expect(customRoot).toHaveAttribute('data-foobar', otherProps['data-foobar']);
    });

    it('forwards custom props to the customized element defined with a function', async () => {
      const otherProps = {
        lang: 'fr',
        'data-foobar': randomStringValue(),
        ...(button && { nativeButton }),
      };

      await render(
        cloneElement(element, {
          render: (props: any) => {
            return <Dynamic component={Element} {...props} data-testid="custom-root" />;
          },
          ...otherProps,
        }),
      );

      const customRoot = screen.getByTestId('custom-root');
      expect(customRoot).toHaveAttribute('lang', otherProps.lang);
      expect(customRoot).toHaveAttribute('data-foobar', otherProps['data-foobar']);
    });

    // Solid: the tag-name form of `render` stands in for upstream's React element.
    it('forwards custom props to the customized element defined with a tag name', async () => {
      const otherProps = {
        lang: 'fr',
        'data-foobar': randomStringValue(),
        ...(button && { nativeButton }),
      };

      await render(
        cloneElement(element, {
          render: Element,
          'data-testid': 'custom-root',
          ...otherProps,
        }),
      );

      const customRoot = screen.getByTestId('custom-root');
      expect(customRoot.tagName).toBe(Element.toUpperCase());
      expect(customRoot).toHaveAttribute('lang', otherProps.lang);
      expect(customRoot).toHaveAttribute('data-foobar', otherProps['data-foobar']);
    });

    it('forwards the custom `style` attribute defined on the component', async () => {
      await render(
        cloneElement(element, {
          style: { color: 'green' },
          'data-testid': 'custom-root',
        }),
      );

      const customRoot = screen.getByTestId('custom-root');
      expect(customRoot).toHaveAttribute('style');
      expect(customRoot.getAttribute('style')).toContain('color: green');
    });
  });
}
