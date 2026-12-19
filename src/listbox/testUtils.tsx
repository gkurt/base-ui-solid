// Solid-only: helpers shared by the Listbox tests. Upstream uses `createRenderer` from
// `#test-utils`, whose `render(element)` returns `user` (`@testing-library/user-event`) and
// `setProps` (re-renders the element with merged props). Here `render` takes a component and its
// initial props; `setProps` writes them through a signal and flushes.
import type { JSX } from '@solidjs/web';
import { render as baseRender } from 'test-utils';
import { signal } from '../base-utils/signal';
import { flushMicrotasks, setupUser } from '../select/testUtils';

export { flushMicrotasks, setupUser };

export function render(ui: () => JSX.Element): RenderResult<never>;
export function render<P extends object>(
  Component: (props: P) => JSX.Element,
  props: P,
): RenderResult<P>;
export function render(Component: (props: any) => JSX.Element, initialProps?: object) {
  const user = setupUser();
  const [props, setPropsSignal] = signal<Record<string, any>>({ ...(initialProps ?? {}) });
  const result = baseRender(() => <Component {...props()} />);
  return {
    ...result,
    user,
    async setProps(nextProps: Record<string, any>) {
      setPropsSignal((previous) => ({ ...previous, ...nextProps }));
      await flushMicrotasks();
    },
  };
}

type RenderResult<P> = ReturnType<typeof baseRender> & {
  user: ReturnType<typeof setupUser>;
  setProps: (nextProps: Partial<P>) => Promise<void>;
};
