// Port of packages/react/src/use-render/useRender.test.tsx (rewritten for Solid rendering).
import { describe, expect, it } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, flush } from 'test-utils';
import { useRender } from './useRender';

describe('useRender', () => {
  it('render function does not overwrite class when unspecified', () => {
    function TestComponent(props: { class?: string; render?: any }) {
      return useRender({
        render: props.render,
        props: { class: 'internal' },
        state: {},
      });
    }
    render(() => (
      <TestComponent render={(p: any) => <span data-testid="el" {...p} />} />
    ));
    expect(screen.getByTestId('el').className).toBe('internal');
  });

  it('refs are handled as expected', () => {
    let refValue: HTMLElement | null = null;
    let callbackValue: HTMLElement | null = null;
    function TestComponent() {
      const ref = { current: null as HTMLElement | null };
      const element = useRender({
        ref: [ref, (el: HTMLElement) => (callbackValue = el)],
        props: { 'data-testid': 'el' },
      });
      refValue = ref.current;
      return element;
    }
    render(() => <TestComponent />);
    expect(callbackValue).toBe(screen.getByTestId('el'));
    expect(refValue).toBe(screen.getByTestId('el'));
  });

  describe('param: defaultTagName', () => {
    it('renders div by default if no defaultTagName and no render params are provided', () => {
      render(() => useRender({ props: { 'data-testid': 'el' } }));
      expect(screen.getByTestId('el').tagName).toBe('DIV');
    });

    it('renders the element with the default tag with no render prop', () => {
      render(() => useRender({ defaultTagName: 'span', props: { 'data-testid': 'el' } }));
      expect(screen.getByTestId('el').tagName).toBe('SPAN');
    });

    it('is overwritten by the render prop', () => {
      render(() =>
        useRender({ defaultTagName: 'span', render: 'section', props: { 'data-testid': 'el' } }),
      );
      expect(screen.getByTestId('el').tagName).toBe('SECTION');
    });
  });

  describe('state to data attributes', () => {
    it('converts state to data attributes and follows state changes', () => {
      const [active, setActive] = createSignal(true, { ownedWrite: true });
      render(() =>
        useRender({
          props: { 'data-testid': 'el' },
          state: {
            get active() {
              return active();
            },
            size: 2,
            label: undefined,
          },
        }),
      );
      const el = screen.getByTestId('el');
      expect(el).toHaveAttribute('data-active', '');
      expect(el).toHaveAttribute('data-size', '2');
      expect(el).not.toHaveAttribute('data-label');
      setActive(false);
      flush();
      expect(el).not.toHaveAttribute('data-active');
    });

    it('props override state-based data attributes', () => {
      render(() =>
        useRender({
          props: { 'data-testid': 'el', 'data-active': 'custom' },
          state: { active: true },
        }),
      );
      expect(screen.getByTestId('el')).toHaveAttribute('data-active', 'custom');
    });

    it('supports custom stateAttributesMapping for kebab-case conversion', () => {
      render(() =>
        useRender({
          props: { 'data-testid': 'el' },
          state: { isActive: true },
          stateAttributesMapping: {
            isActive: (value) => (value ? { 'data-is-active': '' } : null),
          },
        }),
      );
      expect(screen.getByTestId('el')).toHaveAttribute('data-is-active', '');
    });
  });

  it('keeps children stable when state changes', () => {
    const [count, setCount] = createSignal(0, { ownedWrite: true });
    let created = 0;
    function Child() {
      created += 1;
      return <i>child</i>;
    }
    render(() =>
      useRender({
        props: {
          'data-testid': 'el',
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
    expect(screen.getByTestId('el')).toHaveAttribute('data-count', '1');
    expect(created).toBe(1);
  });
});
