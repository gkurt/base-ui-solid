// Port of packages/react/src/preview-card/portal/PreviewCardPortal.test.tsx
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
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<PreviewCard.Portal />', () => {
  describeConformance((props) => <PreviewCard.Portal keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <PreviewCard.Root open>{node()}</PreviewCard.Root>);
    },
  }));

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal keepMounted data-testid="portal" ref={ref} class="portal" />
        </PreviewCard.Root>
      ));
      const portal = screen.getByTestId('portal');
      expect(portal).toBeInstanceOf(window.HTMLDivElement);
      expect(portal).toHaveClass('portal');
      expect(ref).toHaveBeenCalledWith(portal);
    });
  });

  describe('Portal conformance', () => {
    function TestPortal(props: { container?: PreviewCard.Portal.Props['container'] }) {
      return (
        <PreviewCard.Root open>
          <PreviewCard.Portal container={props.container}>
            <PreviewCard.Positioner>
              <PreviewCard.Popup data-testid="popup">Popup</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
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
});
