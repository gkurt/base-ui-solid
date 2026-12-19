// Port of packages/react/test/conformanceTests/renderProp.tsx
//
// Solid: `render` is a tag name or a `(props, state) => JSX` function; there is no React-element
// form to clone.
// - 'renders a customized root element with an element' becomes '... with a tag name' (no wrapper:
//   a tag name renders the element itself).
// - 'should merge the rendering element ref with the custom component ref' becomes a check that the
//   ref reaches the element rendered from a tag name: a tag name has no ref of its own to merge.
// - 'should merge the rendering element className with the custom component className' and its
//   resolved-className variant are dropped: a tag name has no class of its own. The state-callback
//   class is checked in className.tsx.
// - The function form also receives the state, which is checked to be an object.
import { expect, describe } from 'vitest';
import { Dynamic, type JSX } from '@solidjs/web';
import { screen } from 'test-utils';
import type {
  ConformanceElement,
  BaseUiConformanceTestsOptions,
} from '../describeConformance';
import { cloneElement, conformanceIt, randomStringValue, throwMissingPropError } from './utils';

export function testRenderProp(
  element: ConformanceElement,
  getOptions: () => BaseUiConformanceTestsOptions,
) {
  const {
    render,
    testRenderPropWith: Element = 'div',
    button = false,
    wrappingAllowed = true,
  } = getOptions();

  if (!render) {
    throwMissingPropError('render');
  }

  const nativeButton = Element === 'button';

  // Solid: `ref` is an ordinary prop, so no `forwardRef`.
  function Wrapper(props: Record<string, any>): JSX.Element {
    return wrappingAllowed ? (
      <div data-testid="base-ui-wrapper">
        <Dynamic component={Element} {...props} data-testid="wrapped" />
      </div>
    ) : (
      <Dynamic component={Element} {...props} data-testid="wrapped" />
    );
  }

  describe('prop: render', () => {
    const it = conformanceIt(getOptions, 'renderProp');

    it('renders a customized root element with a function', async () => {
      const testValue = randomStringValue();
      let receivedState: unknown;

      await render(
        cloneElement(element, {
          render: (props: any, state: unknown) => {
            receivedState = state;
            return <Wrapper {...props} data-test-value={testValue} />;
          },
          ...(button && { nativeButton }),
        }),
      );

      expect(screen.queryAllByTestId('base-ui-wrapper')).toHaveLength(wrappingAllowed ? 1 : 0);
      expect(screen.queryByTestId('wrapped')).not.toBe(null);
      expect(screen.queryByTestId('wrapped')).toHaveAttribute('data-test-value', testValue);
      expect(typeof receivedState).toBe('object');
    });

    it('renders a customized root element with a tag name', async () => {
      const testValue = randomStringValue();

      await render(
        cloneElement(element, {
          render: Element,
          'data-testid': 'wrapped',
          'data-test-value': testValue,
          ...(button && { nativeButton }),
        }),
      );

      const wrapped = screen.getByTestId('wrapped');
      expect(wrapped.tagName).toBe(Element.toUpperCase());
      expect(wrapped).toHaveAttribute('data-test-value', testValue);
    });

    it('should pass the ref to the custom component', async () => {
      let instanceFromRef: HTMLElement | null = null;

      await render(
        cloneElement(element, {
          ref: (el: HTMLElement | null) => {
            instanceFromRef = el;
          },
          render: (props: any) => <Wrapper {...props} />,
          'data-testid': 'wrapped',
          ...(button && { nativeButton }),
        }),
      );

      expect(instanceFromRef!.tagName).toBe(Element.toUpperCase());
      expect(instanceFromRef!).toHaveAttribute('data-testid', 'wrapped');
    });

    it('should pass the ref to the element rendered from a tag name', async () => {
      let refA: HTMLElement | null = null;

      await render(
        cloneElement(element, {
          ref: (el: HTMLElement | null) => {
            refA = el;
          },
          render: Element,
          'data-testid': 'wrapped',
          ...(button && { nativeButton }),
        }),
      );

      expect(refA).not.toBe(null);
      expect(refA!.tagName).toBe(Element.toUpperCase());
      expect(refA!).toHaveAttribute('data-testid', 'wrapped');
    });
  });
}
