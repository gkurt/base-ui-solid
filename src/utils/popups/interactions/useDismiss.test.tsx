// Solid-only: upstream has no `useDismiss.test.tsx` (its behavior is covered through the popup
// components). These cases check Escape, outside presses (sloppy and intentional), the
// `bubbles` option, and that nested popups only dismiss the topmost one, with and without a
// `PopupTree`.
import { describe, expect, it, vi } from 'vitest';
import { onSettled, Show } from 'solid-js';
import { Portal, type JSX } from '@solidjs/web';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import type { BaseUIChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import { useFloatingRootStore } from '../floating-root/useFloatingRootStore';
import { PopupTree, PopupTreeNode, usePopupParentNodeId, usePopupTree } from '../tree/PopupTree';
import { useDismiss } from './useDismiss';
import type { UseDismissProps } from './useDismiss';
import { useTestInteractions } from '../../../../test/useTestInteractions';

function Popup(props: {
  label: string;
  nodeId?: string;
  dismiss?: UseDismissProps;
  initialOpen?: boolean;
  portal?: boolean;
  onOpenChange?: (open: boolean, details: BaseUIChangeEventDetails<string>) => void;
  children?: JSX.Element;
}) {
  const [open, setOpen] = signal(props.initialOpen ?? true);
  const [reference, setReference] = signal<Element | null>(null);
  const [floating, setFloating] = signal<HTMLElement | null>(null);
  const tree = usePopupTree();
  const parentId = usePopupParentNodeId();

  const store = useFloatingRootStore({
    get open() {
      return open();
    },
    onOpenChange(nextOpen, details) {
      props.onOpenChange?.(nextOpen, details);
      setOpen(nextOpen);
    },
    elements: {
      get anchor() {
        return reference();
      },
      get positionerElement() {
        return floating();
      },
    },
    nodeId: props.nodeId,
  });

  // Stands in for the node snapshot `useFloating()` publishes.
  if (tree && props.nodeId) {
    const node = {
      id: props.nodeId,
      parentId,
      context: {
        get open() {
          return store.select('open');
        },
        elements: {
          get floating() {
            return store.select('positionerElement');
          },
          domReference: null,
        },
        rootStore: store,
      },
    };
    tree.addNode(node);
    onSettled(() => () => tree.removeNode(node));
  }

  const { getReferenceProps, getFloatingProps } = useTestInteractions([
    useDismiss(store, props.dismiss),
  ]);

  function Floating() {
    let element!: HTMLDivElement;
    onSettled(() => {
      setFloating(element);
      return () => setFloating(null);
    });
    const content = (
      <div
        data-testid={props.label}
        {...getFloatingProps({ ref: (el: HTMLDivElement) => (element = el) })}
      >
        <button>{props.label} inside</button>
        <PopupTreeNode id={props.nodeId}>{props.children}</PopupTreeNode>
      </div>
    );
    return props.portal ? <Portal>{content}</Portal> : content;
  }

  return (
    <>
      <button {...getReferenceProps({ ref: (el: Element) => setReference(el) })}>
        {props.label} trigger
      </button>
      <Show when={open()}>
        <Floating />
      </Show>
    </>
  );
}

function pressOutside(element: Element, options: { pointerType?: string } = {}) {
  fireEvent.pointerDown(element, { button: 0, pointerType: options.pointerType ?? 'mouse' });
  fireEvent.mouseDown(element, { button: 0 });
  fireEvent.pointerUp(element, { button: 0, pointerType: options.pointerType ?? 'mouse' });
  fireEvent.mouseUp(element, { button: 0 });
  fireEvent.click(element, { button: 0, detail: 1 });
}

// As upstream's useSwipeDismiss test: a real `Touch` where the environment has one (jsdom has not).
function createTouch(target: EventTarget, point: { clientX: number; clientY: number }) {
  if (typeof Touch === 'function') {
    return new Touch({ identifier: 1, target, ...point });
  }
  return point;
}

const canCreateTouchEvents = (() => {
  if (typeof TouchEvent === 'undefined') {
    return false;
  }
  try {
    createTouch(document.body, { clientX: 0, clientY: 0 });
    return true;
  } catch {
    return false;
  }
})();

describe('useDismiss', () => {
  describe('escapeKey', () => {
    it('closes on Escape from the floating element', () => {
      const onOpenChange = vi.fn();
      render(() => <Popup label="a" onOpenChange={onOpenChange} />);

      fireEvent.keyDown(screen.getByText('a inside'), { key: 'Escape' });

      expect(screen.queryByTestId('a')).toBe(null);
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(onOpenChange.mock.calls[0][1].reason).toBe(REASONS.escapeKey);
    });

    it('closes on Escape that reaches the document', () => {
      render(() => <Popup label="a" />);

      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(screen.queryByTestId('a')).toBe(null);
    });

    it('does not close when escapeKey is false', () => {
      render(() => <Popup label="a" dismiss={{ escapeKey: false }} />);

      fireEvent.keyDown(screen.getByText('a inside'), { key: 'Escape' });
      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(screen.getByTestId('a')).toBeInTheDocument();
    });

    it('ignores Escape while composing', () => {
      render(() => <Popup label="a" />);

      fireEvent.keyDown(screen.getByText('a inside'), { key: 'Escape', isComposing: true });

      expect(screen.getByTestId('a')).toBeInTheDocument();
    });

    it('does nothing when disabled', () => {
      const [enabled, setEnabled] = signal(false);
      render(() => (
        <Popup
          label="a"
          dismiss={{
            get enabled() {
              return enabled();
            },
          }}
        />
      ));

      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.getByTestId('a')).toBeInTheDocument();

      setEnabled(true);
      flush();

      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByTestId('a')).toBe(null);
    });
  });

  describe('outsidePress', () => {
    it('closes on an outside pointerdown (sloppy)', () => {
      const onOpenChange = vi.fn();
      render(() => (
        <>
          <Popup label="a" onOpenChange={onOpenChange} />
          <button>outside</button>
        </>
      ));

      fireEvent.pointerDown(screen.getByText('outside'), { button: 0, pointerType: 'mouse' });

      expect(screen.queryByTestId('a')).toBe(null);
      expect(onOpenChange.mock.calls[0][1].reason).toBe(REASONS.outsidePress);
    });

    it('does not close on a press inside the floating element or on the reference', () => {
      render(() => <Popup label="a" />);

      pressOutside(screen.getByText('a inside'));
      pressOutside(screen.getByText('a trigger'));

      expect(screen.getByTestId('a')).toBeInTheDocument();
    });

    it('respects the outsidePress callback', () => {
      render(() => (
        <>
          <Popup
            label="a"
            dismiss={{ outsidePress: (event) => (event.target as Element).id !== 'ignored' }}
          />
          <button id="ignored">ignored</button>
          <button>outside</button>
        </>
      ));

      pressOutside(screen.getByText('ignored'));
      expect(screen.getByTestId('a')).toBeInTheDocument();

      pressOutside(screen.getByText('outside'));
      expect(screen.queryByTestId('a')).toBe(null);
    });

    it('closes on an outside click whose press began while open (intentional)', () => {
      render(() => (
        <>
          <Popup label="a" dismiss={{ outsidePressEvent: 'intentional' }} />
          <button>outside</button>
        </>
      ));
      const outside = screen.getByText('outside');

      fireEvent.pointerDown(outside, { button: 0, pointerType: 'mouse' });
      expect(screen.getByTestId('a')).toBeInTheDocument();

      fireEvent.click(outside, { button: 0, detail: 1 });
      expect(screen.queryByTestId('a')).toBe(null);
    });

    it('ignores the trailing click of a press that began before it opened (intentional)', () => {
      render(() => (
        <>
          <Popup label="a" dismiss={{ outsidePressEvent: 'intentional' }} />
          <button>outside</button>
        </>
      ));

      fireEvent.click(screen.getByText('outside'), { button: 0, detail: 1 });
      expect(screen.getByTestId('a')).toBeInTheDocument();

      // A press-less click (keyboard, assistive technology) is accepted.
      fireEvent.click(screen.getByText('outside'), { button: 0, detail: 0 });
      expect(screen.queryByTestId('a')).toBe(null);
    });

    it('ignores the click of a press that started inside and ended outside (intentional)', () => {
      render(() => (
        <>
          <Popup label="a" dismiss={{ outsidePressEvent: 'intentional' }} />
          <button>outside</button>
        </>
      ));
      const inside = screen.getByText('a inside');
      const outside = screen.getByText('outside');

      fireEvent.pointerDown(inside, { button: 0, pointerType: 'mouse' });
      fireEvent.pointerUp(outside, { button: 0, pointerType: 'mouse' });
      fireEvent.click(outside, { button: 0, detail: 1 });
      expect(screen.getByTestId('a')).toBeInTheDocument();

      // Only that one click is ignored.
      pressOutside(outside);
      expect(screen.queryByTestId('a')).toBe(null);
    });

    // Desktop Firefox and WebKit can't create touch events (no `TouchEvent`; WebKit's `Touch` is an
    // illegal constructor), so `touches` never reaches the handler there, as in upstream's suites.
    it.skipIf(!canCreateTouchEvents)('closes on touch only after the touch moves away (sloppy)', () => {
      render(() => (
        <>
          <Popup label="a" />
          <button>outside</button>
        </>
      ));
      const outside = screen.getByText('outside');

      fireEvent.touchStart(outside, { touches: [createTouch(outside, { clientX: 0, clientY: 0 })] });
      expect(screen.getByTestId('a')).toBeInTheDocument();

      fireEvent.touchMove(outside, { touches: [createTouch(outside, { clientX: 0, clientY: 20 })] });
      expect(screen.queryByTestId('a')).toBe(null);
    });
  });

  describe('referencePress', () => {
    it('closes on a reference press when referencePress returns true', () => {
      render(() => <Popup label="a" dismiss={{ referencePress: () => true }} />);

      fireEvent.click(screen.getByText('a trigger'));

      expect(screen.queryByTestId('a')).toBe(null);
    });
  });

  describe('nested popups', () => {
    it('only closes the topmost popup on Escape (tree)', () => {
      render(() => (
        <PopupTree>
          <Popup label="parent" nodeId="parent">
            <Popup label="child" nodeId="child" portal />
          </Popup>
        </PopupTree>
      ));

      fireEvent.keyDown(screen.getByText('child inside'), { key: 'Escape' });
      expect(screen.queryByTestId('child')).toBe(null);
      expect(screen.getByTestId('parent')).toBeInTheDocument();

      fireEvent.keyDown(screen.getByText('parent inside'), { key: 'Escape' });
      expect(screen.queryByTestId('parent')).toBe(null);
    });

    it('only closes the newest popup on an Escape that reaches the document (no tree)', () => {
      render(() => (
        <>
          <Popup label="first" />
          <Popup label="second" />
        </>
      ));

      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByTestId('second')).toBe(null);
      expect(screen.getByTestId('first')).toBeInTheDocument();

      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByTestId('first')).toBe(null);
    });

    it('closes the parent too when the child lets Escape bubble', () => {
      render(() => (
        <PopupTree>
          <Popup label="parent" nodeId="parent">
            <Popup label="child" nodeId="child" portal dismiss={{ bubbles: true }} />
          </Popup>
        </PopupTree>
      ));

      fireEvent.keyDown(screen.getByText('child inside'), { key: 'Escape' });
      expect(screen.queryByTestId('child')).toBe(null);
      // The child's Escape reaches the parent's document listener.
      expect(screen.queryByTestId('parent')).toBe(null);
    });

    it('does not close the parent on a press inside a portaled child (tree)', () => {
      render(() => (
        <PopupTree>
          <Popup label="parent" nodeId="parent">
            <Popup label="child" nodeId="child" portal />
          </Popup>
        </PopupTree>
      ));

      pressOutside(screen.getByText('child inside'));
      expect(screen.getByTestId('parent')).toBeInTheDocument();
      expect(screen.getByTestId('child')).toBeInTheDocument();
    });

    it('does not close the parent on a press inside a portaled child (no tree)', () => {
      render(() => (
        <Popup label="parent">
          <Popup label="child" portal />
        </Popup>
      ));

      pressOutside(screen.getByText('child inside'));
      expect(screen.getByTestId('parent')).toBeInTheDocument();
      expect(screen.getByTestId('child')).toBeInTheDocument();
    });

    it('closes both on an outside press, child first (tree)', () => {
      const calls: string[] = [];
      render(() => (
        <>
          <PopupTree>
            <Popup label="parent" nodeId="parent" onOpenChange={() => calls.push('parent')}>
              <Popup
                label="child"
                nodeId="child"
                portal
                onOpenChange={() => calls.push('child')}
              />
            </Popup>
          </PopupTree>
          <button>outside</button>
        </>
      ));

      fireEvent.pointerDown(screen.getByText('outside'), { button: 0, pointerType: 'mouse' });

      expect(screen.queryByTestId('child')).toBe(null);
      expect(screen.queryByTestId('parent')).toBe(null);
      expect(calls.sort()).toEqual(['child', 'parent']);
    });

    it('keeps the parent open on an outside press when the child does not let it bubble', () => {
      render(() => (
        <>
          <PopupTree>
            <Popup label="parent" nodeId="parent">
              <Popup label="child" nodeId="child" portal dismiss={{ bubbles: false }} />
            </Popup>
          </PopupTree>
          <button>outside</button>
        </>
      ));

      fireEvent.pointerDown(screen.getByText('outside'), { button: 0, pointerType: 'mouse' });

      expect(screen.queryByTestId('child')).toBe(null);
      expect(screen.getByTestId('parent')).toBeInTheDocument();
    });
  });
});
