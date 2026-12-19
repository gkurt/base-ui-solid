// Port of packages/react/src/utils/popups/positioning/useFloating.test.tsx
// Solid: the hook runs once and its result is live, so the test reads it after flushing instead of
// collecting it on every render. Extra cases cover the react-dom `useFloating` port.
import { expect, test, vi } from 'vitest';
import { createSignal } from 'solid-js';
import type { VirtualElement } from '@floating-ui/dom';
import { render, flush, isJSDOM, waitFor } from 'test-utils';
import { PopupTriggerMap } from '../popupTriggerMap';
import { FloatingRootStore } from '../floating-root/FloatingRootStore';
import type { UseFloatingReturn } from '../types';
import { useBaseUIFloating } from './useFloating';

function Test(props: { rootStore: FloatingRootStore; onRender(value: UseFloatingReturn): void }) {
  // eslint-disable-next-line solid/reactivity
  props.onRender(useBaseUIFloating({ rootStore: props.rootStore }));
  return null;
}

function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    left: x,
    top: y,
    width,
    height,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

test('uses the supplied root store while preserving DOM and position references', async () => {
  const referenceElement = document.createElement('button');
  const positionerElement = document.createElement('div');
  document.body.append(referenceElement, positionerElement);

  try {
    const store = new FloatingRootStore({
      open: true,
      anchorElement: referenceElement,
      positionerElement,
      triggerElements: new PopupTriggerMap(),
      defaultPopupId: undefined,
      onOpenChange: vi.fn(),
    });
    let floating: UseFloatingReturn | undefined;

    render(() => (
      <Test
        rootStore={store}
        onRender={(value) => {
          floating = value;
        }}
      />
    ));
    await Promise.resolve();
    flush();

    expect(floating?.context.rootStore).toBe(store);
    expect(store.context.positioning).toBe(floating?.context);
    expect(floating?.refs.floating.current).toBe(positionerElement);
    expect(floating?.elements.domReference).toBe(referenceElement);

    const anchorOverride: VirtualElement = {
      getBoundingClientRect: () => new DOMRect(1, 2, 3, 4),
    };

    floating?.refs.setPositionReference(anchorOverride);
    flush();

    expect(floating?.refs.reference.current).toBe(anchorOverride);
    expect(floating?.elements.reference).toBe(anchorOverride);
    expect(store.state.anchorElement).toBe(referenceElement);
    expect(floating?.elements.domReference).toBe(referenceElement);
  } finally {
    referenceElement.remove();
    positionerElement.remove();
  }
});

test('computes the position and exposes it through getters and floatingStyles', async () => {
  const referenceElement = document.createElement('button');
  const positionerElement = document.createElement('div');
  referenceElement.getBoundingClientRect = () => rect(100, 50, 40, 20);
  positionerElement.getBoundingClientRect = () => rect(0, 0, 60, 30);
  document.body.append(referenceElement, positionerElement);

  try {
    const store = new FloatingRootStore({
      open: true,
      anchorElement: referenceElement,
      positionerElement,
      triggerElements: new PopupTriggerMap(),
      defaultPopupId: undefined,
      onOpenChange: vi.fn(),
    });
    let floating: UseFloatingReturn | undefined;

    render(() => (
      <Test
        rootStore={store}
        onRender={(value) => {
          floating = value;
        }}
      />
    ));

    expect(floating?.isPositioned).toBe(false);
    expect(floating?.floatingStyles).toEqual({
      position: 'absolute',
      left: '0',
      top: '0',
      transform: 'translate(0px, 0px)',
    });

    await waitFor(() => {
      expect(floating?.isPositioned).toBe(true);
    });

    if (isJSDOM) {
      // Centered below the reference. jsdom has no layout, so Floating UI measures the floating
      // element's CSS size as 0x0: x = 100 + 40 / 2 - 0 / 2, y = 50 + 20.
      expect(floating?.x).toBe(120);
      expect(floating?.y).toBe(70);
    }
    // In a browser the offset parent's real geometry also enters the coordinates.
    const { x, y } = floating!;
    expect(floating?.placement).toBe('bottom');
    expect(floating?.context.x).toBe(x);
    expect(floating?.floatingStyles.transform).toBe(`translate(${x}px, ${y}px)`);
  } finally {
    referenceElement.remove();
    positionerElement.remove();
  }
});

test('resets isPositioned when `open` becomes false', async () => {
  const referenceElement = document.createElement('button');
  const positionerElement = document.createElement('div');
  document.body.append(referenceElement, positionerElement);

  try {
    const store = new FloatingRootStore({
      open: true,
      anchorElement: referenceElement,
      positionerElement,
      triggerElements: new PopupTriggerMap(),
      defaultPopupId: undefined,
      onOpenChange: vi.fn(),
    });
    let floating: UseFloatingReturn | undefined;
    const [getOpen, setOpen] = createSignal(true);

    function OpenTest() {
      floating = useBaseUIFloating({
        rootStore: store,
        get open() {
          return getOpen();
        },
      });
      return null;
    }

    render(() => <OpenTest />);

    await waitFor(() => {
      expect(floating?.isPositioned).toBe(true);
    });

    setOpen(false);
    flush();

    expect(floating?.isPositioned).toBe(false);

    // A position computed while closed keeps `isPositioned` false.
    floating?.update();
    await Promise.resolve();
    await Promise.resolve();
    flush();
    expect(floating?.isPositioned).toBe(false);
  } finally {
    referenceElement.remove();
    positionerElement.remove();
  }
});
