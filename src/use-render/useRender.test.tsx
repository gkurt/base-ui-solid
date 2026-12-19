// Port of packages/react/src/use-render/useRender.test.tsx
// Solid: `className` is `class`; a React element in `render` (`render={<span />}`) becomes its tag
// name (`render="span"`); `setProps` writes a signal that a getter passes to the hook.
// Solid-only case at the end: 'keeps children stable when state changes'.
import { describe, expect, it } from 'vitest';
import { createSignal, onSettled } from 'solid-js';
import { flush, render } from 'test-utils';
import { useRender } from './useRender';

describe('useRender', () => {
  it('render props does not overwrite className in a render function when unspecified', async () => {
    function TestComponent(props: {
      render: useRender.Parameters<{}, Element, undefined>['render'];
      class?: string;
    }) {
      const element = useRender({
        get render() {
          return props.render;
        },
        props: {
          get class() {
            return props.class;
          },
        },
      });
      return element;
    }

    const { container } = render(() => (
      <TestComponent
        render={(props: any, state: any) => (
          <span {...props} class={`my-span ${props.class ?? ''}`} {...state} />
        )}
      />
    ));

    const element = container.firstElementChild;

    expect(element).toHaveAttribute('class', 'my-span ');
  });

  it('refs are handled as expected', async () => {
    const refs: Array<{ current: HTMLElement | null }> = [];

    function TestComponent(props: {
      render: useRender.Parameters<{}, Element, undefined>['render'];
      class?: string;
    }) {
      const ref1 = { current: null as HTMLElement | null };
      const ref2 = { current: null as HTMLElement | null };

      onSettled(() => {
        refs[0] = ref1;
        refs[1] = ref2;
      });

      const element = useRender({
        get render() {
          return props.render;
        },
        ref: [ref1, ref2],
        props: {},
      });
      return element;
    }

    const { container } = render(() => (
      <TestComponent render={(props: any, state: any) => <span {...props} {...state} />} />
    ));
    expect(refs.length).toBe(2);

    refs.forEach((ref) => {
      expect(ref).toEqual({ current: container.firstElementChild });
    });
  });

  describe('param: defaultTagName', () => {
    it('renders div by default if no defaultTagName and no render params are provided', async () => {
      function TestComponent() {
        return useRender({});
      }

      const { container } = render(() => <TestComponent />);
      expect(container.firstElementChild).toHaveProperty('tagName', 'DIV');
    });

    it('renders the element with the default tag with no render prop', async () => {
      function TestComponent(props: { defaultTagName: 'div' | 'span' }) {
        return useRender({
          get defaultTagName() {
            return props.defaultTagName;
          },
        });
      }

      const [defaultTagName, setDefaultTagName] = createSignal<'div' | 'span'>('div');
      const { container } = render(() => <TestComponent defaultTagName={defaultTagName()} />);
      expect(container.firstElementChild).toHaveProperty('tagName', 'DIV');

      setDefaultTagName('span');
      flush();
      expect(container.firstElementChild).toHaveProperty('tagName', 'SPAN');
    });

    it('is overwritten by the render prop', async () => {
      function TestComponent(props: {
        render: useRender.Parameters<{}, Element, undefined>['render'];
        defaultTagName: 'div' | 'a';
      }) {
        return useRender({
          get render() {
            return props.render;
          },
          get defaultTagName() {
            return props.defaultTagName;
          },
        });
      }

      const [defaultTagName, setDefaultTagName] = createSignal<'div' | 'a'>('div');
      const { container } = render(() => (
        <TestComponent defaultTagName={defaultTagName()} render="span" />
      ));
      expect(container.firstElementChild).toHaveProperty('tagName', 'SPAN');

      setDefaultTagName('a');
      flush();
      expect(container.firstElementChild).toHaveProperty('tagName', 'SPAN');
    });
  });

  describe('state to data attributes', () => {
    it('converts state to data attributes automatically', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'button',
          state: {
            active: true,
            index: 42,
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const button = container.firstElementChild;

      expect(button).toHaveAttribute('data-active', '');
      expect(button).toHaveAttribute('data-index', '42');
    });

    it('handles undefined values in state', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'div',
          state: {
            defined: 'value',
            notDefined: undefined,
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const div = container.firstElementChild;

      expect(div).toHaveAttribute('data-defined', 'value');
      expect(div).not.toHaveAttribute('data-notdefined');
    });

    it('merges state-based data attributes with existing props', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'button',
          state: {
            form: 'login',
          },
          props: {
            class: 'btn-primary',
            id: 'submit-btn',
            'data-existing': 'prop',
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const button = container.firstElementChild;

      expect(button).toHaveAttribute('data-form', 'login');

      expect(button).toHaveAttribute('class', 'btn-primary');
      expect(button).toHaveAttribute('id', 'submit-btn');

      expect(button).toHaveAttribute('data-existing', 'prop');
    });

    it('props override state-based data attributes', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'button',
          state: {
            active: true,
          },
          props: {
            'data-active': 'false',
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const button = container.firstElementChild;

      expect(button).toHaveAttribute('data-active', 'false');
    });

    it('handles empty state', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'span',
          state: {},
          props: {
            class: 'test-class',
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const span = container.firstElementChild;

      expect(span).toHaveAttribute('class', 'test-class');

      const attributeNames = Array.from(span?.attributes ?? [], (attr) => attr.name);
      expect(attributeNames.filter((name) => name.startsWith('data-'))).toEqual([]);
    });

    it('handles undefined state', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'div',
          state: undefined,
          props: {
            class: 'test-class',
            'data-from-props': 'value',
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const div = container.firstElementChild;

      expect(div).toHaveAttribute('class', 'test-class');
      expect(div).toHaveAttribute('data-from-props', 'value');
    });

    it('converts boolean values in state to data attributes', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'button',
          state: {
            active: true,
            disabled: false,
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const button = container.firstElementChild;

      expect(button).toHaveAttribute('data-active', '');
      expect(button).not.toHaveAttribute('data-disabled');
    });

    it('converts number values in state to data attributes', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'div',
          state: {
            count: 0,
            index: 42,
            percentage: 99.9,
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const div = container.firstElementChild;

      expect(div).not.toHaveAttribute('data-count');
      expect(div).toHaveAttribute('data-index', '42');
      expect(div).toHaveAttribute('data-percentage', '99.9');
    });

    it('supports custom stateAttributesMapping for kebab-case conversion', async () => {
      function TestComponent() {
        const element = useRender({
          render: 'button',
          state: {
            isActive: true,
            itemCount: 5,
            userName: 'John',
          },
          stateAttributesMapping: {
            isActive: (value) => (value ? { 'data-is-active': '' } : null),
            itemCount: (value) => ({ 'data-item-count': value.toString() }),
            userName: (value) => ({ 'data-user-name': value }),
          },
        });
        return element;
      }

      const { container } = render(() => <TestComponent />);
      const button = container.firstElementChild;

      expect(button).toHaveAttribute('data-is-active', '');
      expect(button).toHaveAttribute('data-item-count', '5');
      expect(button).toHaveAttribute('data-user-name', 'John');
    });
  });

  it('keeps children stable when state changes', () => {
    const [count, setCount] = createSignal(0, { ownedWrite: true });
    let created = 0;
    function Child() {
      created += 1;
      return <i>child</i>;
    }
    const { container } = render(() =>
      useRender({
        props: {
          get children() {
            return <Child />;
          },
        },
        state: {
          get count() {
            return count();
          },
        },
      }),
    );
    setCount(1);
    flush();
    expect(container.firstElementChild).toHaveAttribute('data-count', '1');
    expect(created).toBe(1);
  });
});
