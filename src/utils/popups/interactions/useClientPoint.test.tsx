// Port of packages/react/src/utils/popups/interactions/useClientPoint.test.tsx (rewritten for Solid)
// Solid: upstream's `useFloating` test harness becomes `useTestFloating` (a `FloatingRootStore`).
// Upstream reads the reference rect on every render; here it is read whenever the anchor or the
// open state changes, which are the renders the cases rely on. `rerender` with new props becomes
// a signal, and `flushMicrotasks` becomes `flush()`.
import { describe, expect, test, vi } from 'vitest';
import { createMemo, onSettled, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { signal } from '../../../base-utils/signal';
import { createChangeEventDetails } from '../../../internals/createBaseUIEventDetails';
import { REASONS } from '../../../internals/reasons';
import { PopupTriggerMap } from '../popupTriggerMap';
import { FloatingRootStore } from '../floating-root/FloatingRootStore';
import { useClientPoint } from './useClientPoint';
import { useTestInteractions } from '../../../../test/useTestInteractions';
import { useTestFloating } from '../../../../test/floating-ui-tests/useFloating';

type Coords = { x: number; y: number };

function expectLocation({ x, y }: Coords) {
  expect(Number(screen.getByTestId('x')?.textContent)).toBe(x);
  expect(Number(screen.getByTestId('y')?.textContent)).toBe(y);
  expect(Number(screen.getByTestId('width')?.textContent)).toBe(0);
  expect(Number(screen.getByTestId('height')?.textContent)).toBe(0);
}

function expectRect({ x, y, width, height }: DOMRectInit) {
  expect(Number(screen.getByTestId('x')?.textContent)).toBe(x);
  expect(Number(screen.getByTestId('y')?.textContent)).toBe(y);
  expect(Number(screen.getByTestId('width')?.textContent)).toBe(width);
  expect(Number(screen.getByTestId('height')?.textContent)).toBe(height);
}

function createRootStore(referenceElement: HTMLElement) {
  return new FloatingRootStore({
    open: false,
    anchorElement: referenceElement,
    positionerElement: document.createElement('div'),
    triggerElements: new PopupTriggerMap(),
    defaultPopupId: undefined,
    onOpenChange: vi.fn(),
  });
}

function App(props: {
  enabled?: boolean;
  axis?: 'both' | 'x' | 'y';
  openWithFocusEvent?: boolean;
}) {
  const [isOpen, setIsOpen] = signal(false);
  const { refs, store } = useTestFloating({
    open: isOpen,
    onOpenChange: (nextOpen) => setIsOpen(nextOpen),
  });
  const clientPoint = useClientPoint(store, {
    get enabled() {
      return props.enabled;
    },
    get axis() {
      return props.axis;
    },
  });
  const { getReferenceProps, getFloatingProps } = useTestInteractions([clientPoint]);

  const anchor = store.useState('anchor');
  // Upstream reads the rect during render.
  const rect = createMemo(() => {
    isOpen();
    return anchor()?.getBoundingClientRect();
  });

  function handleButtonClick() {
    if (!props.openWithFocusEvent) {
      setIsOpen((v) => !v);
      return;
    }

    store.setOpen(
      true,
      createChangeEventDetails(
        REASONS.triggerFocus,
        new FocusEvent('focus'),
        store.select('anchorElement') as HTMLElement,
      ),
    );
  }

  function Floating() {
    let element!: HTMLDivElement;
    // Upstream's harness receives `null` when the element unmounts.
    onSettled(() => {
      refs.setFloating(element);
      return () => refs.setFloating(null);
    });
    return (
      <div
        data-testid="floating"
        {...getFloatingProps({ ref: (el: HTMLDivElement) => (element = el) })}
        style={{ 'pointer-events': 'none' }}
      >
        Floating
      </div>
    );
  }

  return (
    <>
      <div
        data-testid="reference"
        {...getReferenceProps({ ref: refs.setReference })}
        style={{ width: '0px', height: '0px', 'pointer-events': 'none' }}
      >
        Reference
      </div>
      <Show when={isOpen()}>
        <Floating />
      </Show>
      <button onClick={handleButtonClick} />
      <span data-testid="x">{rect()?.x}</span>
      <span data-testid="y">{rect()?.y}</span>
      <span data-testid="width">{rect()?.width}</span>
      <span data-testid="height">{rect()?.height}</span>
    </>
  );
}

function ClientPointStoreTest(props: { store: FloatingRootStore; enabled?: boolean }) {
  useClientPoint(props.store, {
    get enabled() {
      return props.enabled;
    },
  });
  return null;
}

function mouseMove(target: EventTarget, clientX: number, clientY: number) {
  fireEvent(target as Element, new MouseEvent('mousemove', { bubbles: true, clientX, clientY }));
}

describe('useClientPoint', () => {
  test('uses trigger element when dom reference is missing', () => {
    render(() => <App axis="x" />);

    const reference = screen.getByTestId('reference');
    reference.getBoundingClientRect = () => ({
      x: 10,
      y: 50,
      width: 0,
      height: 0,
      top: 50,
      left: 10,
      right: 10,
      bottom: 50,
      toJSON: () => {},
    });

    fireEvent.mouseMove(reference, {
      clientX: 200,
      clientY: 300,
    });

    expectLocation({ x: 200, y: 50 });
  });

  test('renders at mouse event coords', () => {
    render(() => <App />);

    mouseMove(screen.getByTestId('reference'), 500, 500);
    expectLocation({ x: 500, y: 500 });

    mouseMove(screen.getByTestId('reference'), 1000, 1000);
    expectLocation({ x: 1000, y: 1000 });

    // Window listener isn't registered unless the floating element is open.
    mouseMove(window, 700, 700);
    expectLocation({ x: 1000, y: 1000 });

    fireEvent.click(screen.getByRole('button'));

    mouseMove(screen.getByTestId('reference'), 700, 700);
    expectLocation({ x: 700, y: 700 });

    mouseMove(document.body, 0, 0);
    expectLocation({ x: 0, y: 0 });
  });

  test('cleans up window listener when closing or disabling', () => {
    const [enabled, setEnabled] = signal(true);
    render(() => <App enabled={enabled()} />);

    fireEvent.click(screen.getByRole('button'));

    mouseMove(screen.getByTestId('reference'), 500, 500);

    fireEvent.click(screen.getByRole('button'));

    mouseMove(document.body, 0, 0);
    expectLocation({ x: 500, y: 500 });

    fireEvent.click(screen.getByRole('button'));

    mouseMove(document.body, 500, 500);
    expectLocation({ x: 500, y: 500 });

    setEnabled(false);
    flush();

    mouseMove(document.body, 0, 0);
    expectRect({ x: 0, y: 0, width: 0, height: 0 });
  });

  test('clears virtual references on unmount without retaining a stale DOM reference', () => {
    const reference = document.createElement('button');
    const store = createRootStore(reference);
    const virtualReference = {
      getBoundingClientRect: () => reference.getBoundingClientRect(),
    };

    store.set('anchorOverride', virtualReference);

    const [enabled, setEnabled] = signal(true);
    const { unmount } = render(() => <ClientPointStoreTest store={store} enabled={enabled()} />);

    setEnabled(false);
    flush();

    expect(store.state.anchorOverride).toBe(reference);

    store.set('anchorOverride', virtualReference);
    unmount();

    expect(store.state.anchorOverride).toBe(null);
  });

  test('axis x', () => {
    render(() => <App axis="x" />);

    fireEvent.click(screen.getByRole('button'));

    mouseMove(screen.getByTestId('reference'), 500, 500);

    expectLocation({ x: 500, y: 0 });
  });

  test('axis y', () => {
    render(() => <App axis="y" />);

    fireEvent.click(screen.getByRole('button'));

    mouseMove(screen.getByTestId('reference'), 500, 500);

    expectLocation({ x: 0, y: 500 });
  });

  test.for([
    {
      axis: 'x',
      atCursor: { x: 500, y: 20, width: 0, height: 40 },
      afterReferenceMoves: { x: 550, y: 70, width: 0, height: 40 },
    },
    {
      axis: 'y',
      atCursor: { x: 10, y: 500, width: 30, height: 0 },
      afterReferenceMoves: { x: 60, y: 550, width: 30, height: 0 },
    },
  ] as const)(
    'keeps the reference size on the untracked axis when tracking $axis',
    ({ axis, atCursor, afterReferenceMoves }) => {
      render(() => <App axis={axis} />);

      const reference = screen.getByTestId('reference');
      let referenceRect = { x: 10, y: 20, width: 30, height: 40 };

      reference.getBoundingClientRect = () => {
        const { x, y, width, height } = referenceRect;
        return {
          x,
          y,
          width,
          height,
          top: y,
          right: x + width,
          bottom: y + height,
          left: x,
          toJSON: () => {},
        };
      };

      mouseMove(reference, 500, 500);

      expectRect(atCursor);

      // Opening re-reads the same virtual element as an auto-update. The open wasn't a hover,
      // so the cursor point keeps its offset from the reference instead of snapping back.
      referenceRect = { x: 60, y: 70, width: 30, height: 40 };

      fireEvent.click(screen.getByRole('button'));

      expectRect(afterReferenceMoves);
    },
  );

  test('removes window listener when cursor lands on floating element', () => {
    render(() => <App />);

    fireEvent.click(screen.getByRole('button'));

    mouseMove(screen.getByTestId('reference'), 500, 500);
    mouseMove(screen.getByTestId('floating'), 500, 500);
    mouseMove(document.body, 0, 0);

    expectLocation({ x: 500, y: 500 });
  });

  test('reattaches window listener after cursor returns from floating element to reference', () => {
    render(() => <App />);

    fireEvent.click(screen.getByRole('button'));

    mouseMove(screen.getByTestId('reference'), 500, 500);
    mouseMove(screen.getByTestId('floating'), 500, 500);
    mouseMove(document.body, 0, 0);

    expectLocation({ x: 500, y: 500 });

    mouseMove(screen.getByTestId('reference'), 600, 700);
    // Reapply deterministic coordinates after the effect attaches the window listener.
    mouseMove(screen.getByTestId('reference'), 600, 700);

    expectLocation({ x: 600, y: 700 });

    mouseMove(document.body, 100, 200);
    expectLocation({ x: 100, y: 200 });
  });

  test('restores the DOM reference when opened by a non-mouse event', () => {
    render(() => <App openWithFocusEvent />);

    const reference = screen.getByTestId('reference');

    reference.getBoundingClientRect = () => ({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      top: 20,
      right: 40,
      bottom: 60,
      left: 10,
      toJSON: () => {},
    });

    mouseMove(reference, 500, 500);
    expectLocation({ x: 500, y: 500 });

    fireEvent.click(screen.getByRole('button'));
    expectRect({ x: 10, y: 20, width: 30, height: 40 });

    mouseMove(document.body, 100, 200);
    mouseMove(reference, 300, 400);
    expectRect({ x: 10, y: 20, width: 30, height: 40 });
  });
});
