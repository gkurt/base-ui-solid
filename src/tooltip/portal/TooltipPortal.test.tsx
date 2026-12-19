// Port of packages/react/src/tooltip/portal/TooltipPortal.test.tsx
//
// Solid: rewritten against `test-utils`; `setProps` becomes signals. The 'conformance' block
// (element, ref, class) stays alongside `describeConformance`; `portalConformanceTests` is ported
// as 'Portal conformance' for its `container` cases.
// Dropped: the `portalConformanceTests` event-propagation cases (React-tree propagation through
// portals), container-resolution cases that count React commits / layout effects, `React.Activity`
// cases, and the React element `render` prop cases.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { isInaccessible } from '@testing-library/dom';
import { Tooltip } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Tooltip.Portal />', () => {
  describeConformance((props) => <Tooltip.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Tooltip.Root open>{node()}</Tooltip.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <Tooltip.Root open>
          <Tooltip.Portal data-testid="portal" ref={ref} class="portal" />
        </Tooltip.Root>
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal).toHaveClass('portal');
      expect(ref).toHaveBeenCalledWith(portal);
    });
  });

  describe('Portal conformance', () => {
    function TestPortal(props: { container?: Tooltip.Portal.Props['container'] }) {
      return (
        <Tooltip.Root open>
          <Tooltip.Portal container={props.container}>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Popup</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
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
  });

  describe('prop: keepMounted', () => {
    function ClosedTooltip(props: { keepMounted?: boolean }) {
      return (
        <Tooltip.Root>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal keepMounted={props.keepMounted}>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      );
    }

    it('renders the closed popup as hidden instead of unmounting it', async () => {
      render(() => <ClosedTooltip keepMounted />);

      // jest-dom has no `toBeInaccessible`: check that the closed popup is mounted but hidden.
      expect(isInaccessible(screen.getByTestId('popup'))).toBe(true);
    });

    it('unmounts the closed popup by default', async () => {
      render(() => <ClosedTooltip />);

      expect(screen.queryByTestId('popup')).toBe(null);
    });
  });
});
