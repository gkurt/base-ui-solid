// Port of packages/react/src/internals/useRenderElement.test.tsx
// Solid: `className` is `class`; `forwardRef` becomes a `ref` prop; component props are read
// through `omit` instead of destructuring; `render` accepts a tag name or a function.
// Dropped:
// - 'handles enabled toggles across rerenders' and 'updates merged refs and event handlers when
//   ref shape changes across rerenders': `enabled` and the refs are read once at setup (a Solid
//   component body runs once; conditional parts are wrapped in `<Show>` by their caller).
// - 'does not warn when render is passed as a React element', 'accepts render as a React element
//   and clones it with merged props', 'forwards ref to render element', 'merges className from
//   render element and component props', 'merges className function with render element', 'merges
//   style from render element and component props', 'merges style function with render element',
//   'handles lazy elements', 'lazy-wrapped render element (Flight shape)' (all cases), 'throws
//   error for invalid render element in development', 'handles render element with existing ref':
//   React elements in `render` (cloned upstream), `React.lazy` and Server Components have no Solid
//   counterpart.
// The uppercase-name warning names only the callback form (no `render={<Component />}` in Solid).
import { vi, expect, describe, it } from 'vitest';
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render } from 'test-utils';
import { EMPTY_OBJECT } from '../base-utils/empty';
import type { BaseUIComponentProps, ComponentRenderFn, HTMLProps } from './types';
import { useRenderElement } from './useRenderElement';

type Ref = ((el: HTMLDivElement) => void) | { current: HTMLDivElement | null } | undefined;

describe('useRenderElement', () => {
  function TestComponent(
    componentProps: BaseUIComponentProps<'div', { active?: boolean }> & {
      active?: boolean;
      ref?: Ref;
    } & Record<`data-${string}`, string>,
  ) {
    const elementProps = omit(componentProps, 'class', 'render', 'active', 'style', 'ref');

    const state = {
      get active() {
        return componentProps.active;
      },
    };

    const element = useRenderElement('div', componentProps, {
      state,
      ref: componentProps.ref,
      props: [elementProps, { class: 'test-component', style: { padding: '10px' } }],
    });

    return element;
  }

  function DirectPropsTestComponent(
    componentProps: BaseUIComponentProps<'div', { active?: boolean }> & { active?: boolean },
  ) {
    const elementProps = omit(componentProps, 'class', 'render', 'active', 'style');

    return useRenderElement('div', componentProps, {
      state: {
        get active() {
          return componentProps.active;
        },
      },
      props: elementProps,
    });
  }

  function ArrayPropsTestComponent(
    componentProps: BaseUIComponentProps<'div', { active?: boolean }> & { active?: boolean },
  ) {
    const elementProps = omit(componentProps, 'class', 'render', 'active', 'style');

    return useRenderElement('div', componentProps, {
      state: {
        get active() {
          return componentProps.active;
        },
      },
      props: [elementProps, { class: 'test-component' }],
    });
  }

  function DisabledPropsTestComponent(props: { propsGetter: () => JSX.HTMLAttributes<HTMLDivElement> }) {
    return useRenderElement(
      'div',
      {},
      {
        enabled: false,
        props: [props.propsGetter],
      },
    );
  }

  it('accepts className as function', () => {
    const { container } = render(() => (
      <TestComponent
        active
        class={(state) => (state.active ? 'active-class' : 'inactive-class')}
      />
    ));

    const element = container.firstElementChild;

    expect(element).toHaveAttribute('class', 'active-class test-component');
  });

  it('accepts className as function that returns undefined', () => {
    const { container } = render(() => (
      <TestComponent class={(state) => (state.active ? 'active-class' : undefined)} />
    ));

    const element = container.firstElementChild;

    expect(element).toHaveAttribute('class', 'test-component');
  });

  it('accepts style as function', () => {
    const { container } = render(() => (
      <TestComponent
        active
        style={(state) => ({ color: state.active ? 'rgb(255,0,0)' : 'rgb(0,255,0)' })}
      />
    ));

    const element = container.firstElementChild;

    expect(element?.getAttribute('style')).toBe('padding: 10px; color: rgb(255, 0, 0);');
  });

  it('accepts style as function that returns undefined', () => {
    const { container } = render(() => (
      <TestComponent style={(state) => (state.active ? { color: 'rgb(255,0,0)' } : undefined)} />
    ));

    const element = container.firstElementChild;

    expect(element?.getAttribute('style')).toBe('padding: 10px;');
  });

  it('makes single prop objects preventable', () => {
    const handleMouseDown = vi.fn((event) => {
      event.preventBaseUIHandler();
    });

    const { container } = render(() => <DirectPropsTestComponent onMouseDown={handleMouseDown} />);

    const element = container.firstElementChild as HTMLDivElement;

    expect(() =>
      element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    ).not.toThrow();
    expect(handleMouseDown).toHaveBeenCalledTimes(1);
  });

  it('makes multi-prop arrays preventable when the event handler is first', () => {
    const handleMouseDown = vi.fn((event) => {
      event.preventBaseUIHandler();
    });

    const { container } = render(() => <ArrayPropsTestComponent onMouseDown={handleMouseDown} />);

    const element = container.firstElementChild as HTMLDivElement;

    expect(() =>
      element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    ).not.toThrow();
    expect(handleMouseDown).toHaveBeenCalledTimes(1);
  });

  it('makes obscure single-prop events preventable', () => {
    const handleContextMenu = vi.fn((event) => {
      event.preventBaseUIHandler();
    });

    const { container } = render(() => (
      <DirectPropsTestComponent onContextMenu={handleContextMenu} />
    ));

    const element = container.firstElementChild as HTMLDivElement;

    expect(() =>
      element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })),
    ).not.toThrow();
    expect(handleContextMenu).toHaveBeenCalledTimes(1);
  });

  it('makes obscure multi-prop array events preventable when the event handler is first', () => {
    const handleContextMenu = vi.fn((event) => {
      event.preventBaseUIHandler();
    });

    const { container } = render(() => (
      <ArrayPropsTestComponent onContextMenu={handleContextMenu} />
    ));

    const element = container.firstElementChild as HTMLDivElement;

    expect(() =>
      element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })),
    ).not.toThrow();
    expect(handleContextMenu).toHaveBeenCalledTimes(1);
  });

  it('does not resolve props when disabled', () => {
    const propsGetter = vi.fn(() => ({
      onMouseDown() {},
    }));

    const { container } = render(() => <DisabledPropsTestComponent propsGetter={propsGetter} />);

    expect(container.firstElementChild).toBeNull();
    expect(propsGetter).not.toHaveBeenCalled();
  });

  describe('prop: render', () => {
    it('accepts render as a function that receives props and state', () => {
      const renderCalls: Array<[HTMLProps, { active?: boolean }]> = [];
      const renderFn: ComponentRenderFn<HTMLProps, { active?: boolean }> = (props, state) => {
        renderCalls.push([props, state]);
        return <span {...props} data-active={String(state.active)} />;
      };

      const { container } = render(() => (
        <TestComponent active render={renderFn} data-testid="custom" />
      ));

      const element = container.firstElementChild;

      expect(renderCalls.length).toBeGreaterThan(0);
      const [firstCallProps, firstCallState] = renderCalls[0];
      expect(firstCallProps).toMatchObject({
        class: 'test-component',
        'data-testid': 'custom',
      });
      expect(firstCallProps.style).toEqual({ padding: '10px' });
      expect({ ...firstCallState }).toEqual({ active: true });
      expect(element?.tagName).toBe('SPAN');
      expect(element).toHaveAttribute('data-testid', 'custom');
      expect(element).toHaveAttribute('data-active', 'true');
    });

    it('warns when render is passed a function with an uppercase name', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockName('console.warn')
        .mockImplementation(() => {});

      function UppercaseRenderPropWarningTestComponent(props: HTMLProps) {
        return <span {...props} />;
      }

      render(() => <TestComponent render={UppercaseRenderPropWarningTestComponent} />);

      expect(warnSpy.mock.calls.length).toBe(1);
      expect(warnSpy.mock.calls[0][0]).toContain(
        'Base UI: The `render` prop received a function named `UppercaseRenderPropWarningTestComponent` that starts with an uppercase letter.',
      );
      expect(warnSpy.mock.calls[0][0]).toContain(
        'Use `render={(props) => <Component {...props} />}` instead.',
      );
      warnSpy.mockRestore();
    });

    it('warns when render is passed a function with an uppercase acronym prefix', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockName('console.warn')
        .mockImplementation(() => {});

      function UIInput(props: HTMLProps) {
        return <span {...props} />;
      }

      render(() => <TestComponent render={UIInput} />);

      expect(warnSpy.mock.calls.length).toBe(1);
      warnSpy.mockRestore();
    });

    it('does not warn when render is passed a lowercase callback', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockName('console.warn')
        .mockImplementation(() => {});

      const renderFn = (props: HTMLProps) => <span {...props} />;

      render(() => <TestComponent render={renderFn} />);

      expect(warnSpy.mock.calls.length).toBe(0);
      warnSpy.mockRestore();
    });

    it('does not warn when render is passed a screaming snake case callback', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockName('console.warn')
        .mockImplementation(() => {});

      const renderFn = (props: HTMLProps) => <span {...props} />;
      Object.defineProperty(renderFn, 'name', {
        value: 'DEFAULT_RENDER',
      });

      render(() => <TestComponent render={renderFn} />);

      expect(warnSpy.mock.calls.length).toBe(0);
      warnSpy.mockRestore();
    });

    it('does not warn when render is passed a callback with an inferred useCallback name', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockName('console.warn')
        .mockImplementation(() => {});

      const renderFn = (props: HTMLProps) => <span {...props} />;
      Object.defineProperty(renderFn, 'name', {
        value: 'DropdownMenuExample.useCallback[renderSearchInput]',
      });

      render(() => <TestComponent render={renderFn} />);

      expect(warnSpy.mock.calls.length).toBe(0);
      warnSpy.mockRestore();
    });
  });

  describe('EMPTY_OBJECT mutation safety', () => {
    // This test verifies that the hook doesn't attempt to mutate EMPTY_OBJECT
    // which would throw a TypeError in strict mode since it's frozen.
    function MinimalComponent(
      componentProps: BaseUIComponentProps<'div', Record<string, never>> & { ref?: Ref },
    ) {
      // Using EMPTY_OBJECT as state and no additional props simulates the edge case
      // where mergeObjects might return undefined and fall back to EMPTY_OBJECT
      const element = useRenderElement('div', componentProps, {
        state: EMPTY_OBJECT,
        ref: componentProps.ref,
        // No props passed - relies on stateProps which will be {}
      });

      return element;
    }

    it('does not throw when className is provided with minimal props', () => {
      const { container } = render(() => <MinimalComponent class="test-class" />);
      expect(container.firstElementChild).not.toBeNull();
      expect(container.firstElementChild).toHaveAttribute('class', 'test-class');
    });

    it('does not throw when style is provided with minimal props', () => {
      const { container } = render(() => <MinimalComponent style={{ color: 'red' }} />);
      expect(container.firstElementChild).not.toBeNull();
      const element = container.firstElementChild as HTMLElement;
      expect(element.style.color).toBe('red');
    });
  });
});
