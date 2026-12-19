// Port of packages/react/src/popover/portal/PopoverPortal.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes signals. The 'conformance' block
// (element, ref, class) stays alongside `describeConformance`; `portalConformanceTests` is ported
// as 'Portal conformance' for its `container` cases.
// Dropped: the `portalConformanceTests` event-propagation cases (React-tree propagation through
// portals), container-resolution cases that count React commits / layout effects, and
// `React.Activity` cases.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Popover.Portal />', () => {
  describeConformance((props) => <Popover.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Popover.Root open>{node()}</Popover.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <Popover.Root open>
          <Popover.Portal data-testid="portal" ref={ref} class="portal" />
        </Popover.Root>
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal).toHaveClass('portal');
      expect(ref).toHaveBeenCalledWith(portal);
    });
  });

  describe('Portal conformance', () => {
    function TestPortal(props: { container?: Popover.Portal.Props['container'] }) {
      return (
        <Popover.Root open>
          <Popover.Portal container={props.container}>
            <Popover.Positioner>
              <Popover.Popup data-testid="popup">Popup</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      );
    }

    const getPopup = () => screen.getByTestId('popup');

    function withContainer(run: (container: HTMLElement) => void | Promise<void>) {
      return async () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        try {
          await run(container);
        } finally {
          container.remove();
        }
      };
    }

    describe('prop: container', () => {
      it(
        'renders the popup inside an element',
        withContainer((container) => {
          render(() => <TestPortal container={container} />);
          expect(container).toContainElement(getPopup());
        }),
      );

      it(
        'renders the popup inside the element of a ref',
        withContainer((container) => {
          render(() => <TestPortal container={{ current: container }} />);
          expect(container).toContainElement(getPopup());
        }),
      );

      it('renders the popup inside a container that is set after the first render', async () => {
        function Test() {
          const [container, setContainer] = createSignal<HTMLElement | null>(null);
          const [showContainer, setShowContainer] = createSignal(false);
          queueMicrotask(() => setShowContainer(true));
          return (
            <>
              <Show when={showContainer()}>
                <div ref={setContainer} data-testid="container" />
              </Show>
              <TestPortal container={container()} />
            </>
          );
        }

        render(() => <Test />);
        await Promise.resolve();
        flush();

        expect(screen.getByTestId('container')).toContainElement(getPopup());
      });

      it(
        'moves the popup when the container changes',
        withContainer((container) => {
          const [current, setCurrent] = createSignal<HTMLElement | undefined>(undefined);
          render(() => <TestPortal container={current()} />);
          expect(container).not.toContainElement(getPopup());

          setCurrent(container);
          flush();
          expect(container).toContainElement(getPopup());

          setCurrent(undefined);
          flush();
          expect(getPopup()).toBeInTheDocument();
          expect(container).not.toContainElement(getPopup());
        }),
      );
    });

    describe('prop: keepMounted', () => {
      function KeepMounted(props: { keepMounted?: boolean }) {
        return (
          <Popover.Root>
            <Popover.Trigger>Trigger</Popover.Trigger>
            <Popover.Portal keepMounted={props.keepMounted}>
              <Popover.Positioner>
                <Popover.Popup data-testid="popup">Popup</Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        );
      }

      it('renders the closed popup as hidden instead of unmounting it', () => {
        render(() => <KeepMounted keepMounted />);
        expect(screen.getByTestId('popup')).not.toBeVisible();
      });

      it('unmounts the closed popup by default', () => {
        render(() => <KeepMounted />);
        expect(screen.queryByTestId('popup')).toBe(null);
      });
    });
  });
});
