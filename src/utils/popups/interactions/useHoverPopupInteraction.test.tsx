// Port of packages/react/src/utils/popups/interactions/useHoverPopupInteraction.test.tsx
//
// Solid: rewritten against `test-utils`. Upstream renders through the Floating UI test helper
// `test/floating-ui-tests/useFloating`, which isn't ported; `useTestFloating` below is the part of
// it these tests use. `act(...)` + timers become `vi.advanceTimersByTime` + `flush()`.
import { createSignal, onCleanup, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { vi, expect, describe, it, beforeEach, afterEach, onTestFinished } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import { PopupTreeContext, PopupTreeNode } from '../tree/PopupTree';
import { PopupTreeRegistry } from '../tree/PopupTreeRegistry';
import { useHoverPopupInteraction } from './useHoverPopupInteraction';
import { useHoverTriggerInteraction } from './useHoverTriggerInteraction';

function useTestFloating(options: {
  open: () => boolean;
  onOpenChange: (open: boolean) => void;
  nodeId?: string | undefined;
}) {
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const store = useFloatingRootStore({
    get open() {
      return options.open();
    },
    onOpenChange: options.onOpenChange,
    elements: {
      get anchor() {
        return reference();
      },
      get positionerElement() {
        return floating();
      },
    },
    get nodeId() {
      return options.nodeId;
    },
  });
  return { store, setReference, setFloating };
}

function Floating(props: { setFloating: (node: HTMLElement | null) => void; children?: JSX.Element }) {
  onCleanup(() => props.setFloating(null));
  return (
    <div role="tooltip" ref={(node) => props.setFloating(node)}>
      {props.children}
    </div>
  );
}

function advance(ms: number) {
  vi.advanceTimersByTime(ms);
  flush();
}

describe('useHoverPopupInteraction', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function App(props: { closeDelay?: number; nodeId?: string }) {
    const [open, setOpen] = createSignal(false);
    const triggerElementRef: { current: Element | null } = { current: null };
    const { store, setReference, setFloating } = useTestFloating({
      open,
      onOpenChange: (nextOpen) => setOpen(nextOpen),
      get nodeId() {
        return props.nodeId;
      },
    });
    const referenceProps = useHoverTriggerInteraction(store, {
      triggerElementRef,
      get delay() {
        return { close: props.closeDelay };
      },
    });
    useHoverPopupInteraction(store, {
      get closeDelay() {
        return props.closeDelay;
      },
    });

    return (
      <>
        <button
          {...referenceProps}
          ref={(node) => {
            setReference(node);
            triggerElementRef.current = node;
          }}
        />
        <Show when={open()}>
          <Floating setFloating={setFloating} />
        </Show>
      </>
    );
  }

  it('closes after the close delay when the pointer leaves the floating element', () => {
    render(() => <App closeDelay={100} />);

    const button = screen.getByRole('button');
    fireEvent.mouseEnter(button);

    const tooltip = screen.getByRole('tooltip');
    fireEvent(button, new MouseEvent('mouseleave', { relatedTarget: tooltip }));
    fireEvent.mouseEnter(tooltip);
    fireEvent.mouseLeave(tooltip);

    advance(99);

    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    advance(1);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('keeps the popup open when the floating element is entered before closeDelay elapses', () => {
    render(() => <App closeDelay={500} />);

    const button = screen.getByRole('button');
    fireEvent.mouseEnter(button);

    const tooltip = screen.getByRole('tooltip');
    fireEvent(button, new MouseEvent('mouseleave', { relatedTarget: tooltip }));

    advance(499);

    fireEvent.mouseEnter(tooltip);

    advance(500);

    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    fireEvent.mouseLeave(tooltip);

    advance(499);

    expect(screen.getByRole('tooltip')).toBeInTheDocument();

    advance(1);

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it.each([
    { childState: 'open', childOpen: true },
    { childState: 'closed', childOpen: false },
  ])(
    'keeps the popup open when the pointer leaves it for the floating element of a $childState descendant',
    ({ childOpen }) => {
      const tree = new PopupTreeRegistry();
      const childFloating = document.createElement('div');
      document.body.appendChild(childFloating);
      onTestFinished(() => childFloating.remove());
      tree.addNode({
        id: 'child',
        parentId: 'root',
        context: {
          open: childOpen,
          elements: { floating: childFloating, domReference: null },
          rootStore: { context: {} },
        },
      });

      render(() => (
        <PopupTreeContext value={tree}>
          <App closeDelay={100} nodeId="root" />
        </PopupTreeContext>
      ));

      const button = screen.getByRole('button');
      fireEvent.mouseEnter(button);

      const tooltip = screen.getByRole('tooltip');
      fireEvent(button, new MouseEvent('mouseleave', { relatedTarget: tooltip }));
      fireEvent.mouseEnter(tooltip);
      fireEvent.mouseLeave(tooltip, { relatedTarget: childFloating });

      advance(200);

      expect(screen.getByRole('tooltip')).toBeInTheDocument();
    },
  );

  it.each([
    { name: 'stays open', childOpen: true },
    { name: 'closes', childOpen: false },
  ])(
    'uses the node it renders in for a popup without its own node, and $name on leave',
    ({ childOpen }) => {
      const tree = new PopupTreeRegistry();
      tree.addNode({
        id: 'child',
        parentId: 'root',
        context: {
          open: childOpen,
          elements: { floating: null, domReference: null },
          rootStore: { context: {} },
        },
      });

      render(() => (
        <PopupTreeContext value={tree}>
          <PopupTreeNode id="root">
            <App closeDelay={100} />
          </PopupTreeNode>
        </PopupTreeContext>
      ));

      const button = screen.getByRole('button');
      fireEvent.mouseEnter(button);

      const tooltip = screen.getByRole('tooltip');
      fireEvent(button, new MouseEvent('mouseleave', { relatedTarget: tooltip }));
      fireEvent.mouseEnter(tooltip);
      fireEvent.mouseLeave(tooltip, { relatedTarget: document.body });

      advance(200);

      expect(screen.queryByRole('tooltip') != null).toBe(childOpen);
    },
  );

  it.each([
    { name: 'non-interactive popup content', targetTestId: 'content' },
    { name: 'an ordinary button in the popup', targetTestId: 'action' },
  ])(
    'closes on leave after pressing $name inside an interactive ancestor with aria-haspopup',
    ({ targetTestId }) => {
      function InlineApp() {
        const [open, setOpen] = createSignal(false);
        const triggerElementRef: { current: Element | null } = { current: null };
        const { store, setReference, setFloating } = useTestFloating({
          open,
          onOpenChange: (nextOpen) => setOpen(nextOpen),
        });
        const referenceProps = useHoverTriggerInteraction(store, {
          triggerElementRef,
          delay: { close: 100 },
        });
        useHoverPopupInteraction(store, { closeDelay: 100 });

        return (
          <div tabindex={0} aria-haspopup="dialog">
            <button
              type="button"
              data-testid="trigger"
              {...referenceProps}
              ref={(node) => {
                setReference(node);
                triggerElementRef.current = node;
              }}
            />
            <Show when={open()}>
              <Floating setFloating={setFloating}>
                <span data-testid="content">content</span>
                <button type="button" data-testid="action">
                  action
                </button>
              </Floating>
            </Show>
          </div>
        );
      }

      render(() => <InlineApp />);

      const button = screen.getByTestId('trigger');
      fireEvent.mouseEnter(button);

      const tooltip = screen.getByRole('tooltip');
      fireEvent(button, new MouseEvent('mouseleave', { relatedTarget: tooltip }));
      fireEvent.mouseEnter(tooltip);
      fireEvent.pointerDown(screen.getByTestId(targetTestId));
      fireEvent.mouseLeave(tooltip);

      advance(100);

      expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    },
  );
});
