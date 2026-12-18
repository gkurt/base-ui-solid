// Solid-only: upstream has no test of its own for `popupPositioner.ts` (the Positioner parts cover
// it). These cover the shared Positioner element on a bare popup store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, flush } from 'test-utils';
import { ReactStore } from '../../base-utils/store';
import { createInitialPopupStoreState, createPopupStoreContext, popupStoreSelectors } from './store';
import type { PopupStoreContext, PopupStoreState } from './store';
import type { AdaptiveOriginMiddleware } from './positioning/adaptiveOriginConstants';
import { usePopupPositioner } from './popupPositioner';
import type { PopupPositionerState, UsePopupPositionerReturnValue } from './popupPositioner';
import type { BaseUIComponentProps } from '../../internals/types';
import type { UseAnchorPositioningSharedParameters } from '../../internals/useAnchorPositioning';

type State = PopupStoreState<unknown> & {
  instantType: string | undefined;
  adaptiveOrigin: AdaptiveOriginMiddleware | undefined;
};

const selectors = {
  ...popupStoreSelectors,
  instantType: (state: State) => state.instantType,
  adaptiveOrigin: (state: State) => state.adaptiveOrigin,
};

class TestStore extends ReactStore<State, PopupStoreContext<never>, typeof selectors> {
  constructor() {
    super(
      { ...createInitialPopupStoreState(), instantType: undefined, adaptiveOrigin: undefined },
      createPopupStoreContext(),
      selectors,
    );
  }

  setOpen = vi.fn();

  clearPositioning() {
    this.update({ anchorElement: null, anchorOverride: null });
  }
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

type TestState = PopupPositionerState & { nested: boolean };

function TestPositioner(
  props: BaseUIComponentProps<'div', TestState> &
    UseAnchorPositioningSharedParameters & {
      store: TestStore;
      keepMounted?: boolean;
      onResult?: (result: UsePopupPositionerReturnValue) => void;
    },
) {
  const result = usePopupPositioner<TestState>(props.store, props, {
    get keepMounted() {
      return props.keepMounted ?? false;
    },
    positioning: {
      get sideOffset() {
        return 4;
      },
    },
    state: { nested: true },
  });
  // eslint-disable-next-line solid/reactivity
  props.onResult?.(result);
  return result.element;
}

describe('usePopupPositioner', () => {
  let anchor: HTMLButtonElement;

  beforeEach(() => {
    anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => rect(100, 100, 40, 20);
    document.body.append(anchor);
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: 800,
    });
  });

  afterEach(() => {
    delete (document.documentElement as any).clientWidth;
    delete (document.documentElement as any).clientHeight;
    anchor.remove();
  });

  it('renders a hidden, inert positioner while the popup is closed', () => {
    const store = new TestStore();
    render(() => <TestPositioner store={store} data-testid="positioner" keepMounted />);

    const positioner = screen.getByTestId('positioner');
    expect(positioner).toHaveAttribute('role', 'presentation');
    expect(positioner).toHaveAttribute('hidden');
    expect(positioner).toHaveAttribute('data-closed');
    expect(positioner.style.pointerEvents).toBe('none');
    expect(store.state.positionerElement).toBe(positioner);
  });

  it('positions an open popup against its trigger and renders the shared state', async () => {
    const store = new TestStore();
    const ref = vi.fn();
    let result: UsePopupPositionerReturnValue | undefined;
    store.update({ open: true, mounted: true, activeTriggerElement: anchor });

    render(() => (
      <TestPositioner
        store={store}
        ref={ref}
        data-testid="positioner"
        side="top"
        class={(state) => (state.nested ? 'nested' : undefined)}
        onResult={(value) => {
          result = value;
        }}
      />
    ));

    const positioner = screen.getByTestId('positioner');
    expect(ref).toHaveBeenCalledWith(positioner);
    expect(positioner).not.toHaveAttribute('hidden');
    expect(positioner).toHaveAttribute('data-open');
    expect(positioner).toHaveClass('nested');
    expect(positioner.style.pointerEvents).toBe('');
    expect(result?.open()).toBe(true);
    expect(result?.mounted()).toBe(true);

    await waitFor(() => {
      expect(result?.positioning.isPositioned).toBe(true);
    });

    expect(positioner).toHaveAttribute('data-side', 'top');
    expect(positioner).toHaveAttribute('data-align', 'center');
    // The `positioning` override sets `sideOffset`: y = 100 - 0 - 4 (jsdom measures the
    // positioner as 0x0).
    expect(positioner.style.transform).toBe('translate(120px, 96px)');
  });

  it('disables transitions while the popup is starting', () => {
    const store = new TestStore();
    store.update({ open: true, mounted: true, transitionStatus: 'starting' });
    render(() => <TestPositioner store={store} data-testid="positioner" />);

    const positioner = screen.getByTestId('positioner');
    expect(positioner.style.transition).toBe('none');

    store.set('transitionStatus', 'idle');
    flush();
    expect(positioner.style.transition).toBe('');
  });
});
