// Port of packages/react/src/utils/popups/viewport/usePopupViewport.test.tsx (Solid tests of the hook are added at the end)
import { expect, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, screen, waitFor, flush } from 'test-utils';
import { ReactStore } from '../../../base-utils/store';
import { createInitialPopupStoreState, createPopupStoreContext, popupStoreSelectors } from '../store';
import type { PopupStoreContext, PopupStoreState } from '../store';
import type { Side } from '../../../internals/useAnchorPositioning';
import { adaptiveOrigin } from '../positioning/adaptiveOriginMiddleware';
import {
  calculateRelativePosition,
  getActivationDirection,
  usePopupViewport,
} from './usePopupViewport';
import type { Offset } from './usePopupViewport';

describe('getActivationDirection', () => {
  it('returns undefined without an offset', () => {
    expect(getActivationDirection(null)).toBe(undefined);
  });

  // The value is a space-separated token list (matched with `~=` selectors), so compare tokens
  // rather than the exact string.
  it.each([
    { offset: { horizontal: 100, vertical: 100 }, expected: ['right', 'down'] },
    { offset: { horizontal: -100, vertical: -100 }, expected: ['left', 'up'] },
    { offset: { horizontal: 100, vertical: -100 }, expected: ['right', 'up'] },
    { offset: { horizontal: -100, vertical: 100 }, expected: ['left', 'down'] },
    // An axis within tolerance contributes no token.
    { offset: { horizontal: 100, vertical: 0 }, expected: ['right'] },
    { offset: { horizontal: -100, vertical: 0 }, expected: ['left'] },
    { offset: { horizontal: 0, vertical: 100 }, expected: ['down'] },
    { offset: { horizontal: 0, vertical: -100 }, expected: ['up'] },
    { offset: { horizontal: 0, vertical: 0 }, expected: [] },
    // The tolerance is 5px and exclusive.
    { offset: { horizontal: 5, vertical: 5 }, expected: [] },
    { offset: { horizontal: -5, vertical: -5 }, expected: [] },
    { offset: { horizontal: 5.5, vertical: -5.5 }, expected: ['right', 'up'] },
    { offset: { horizontal: 6, vertical: 6 }, expected: ['right', 'down'] },
    { offset: { horizontal: -6, vertical: -6 }, expected: ['left', 'up'] },
  ] satisfies Array<{ offset: Offset; expected: string[] }>)(
    'returns [$expected] for $offset.horizontal, $offset.vertical',
    ({ offset, expected }) => {
      expect(getActivationDirection(offset)?.split(' ').filter(Boolean)).toEqual(expected);
    },
  );
});

describe('calculateRelativePosition', () => {
  function createElementWithRect(left: number, top: number, width: number, height: number) {
    const element = document.createElement('div');
    const rect = {
      x: left,
      y: top,
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      toJSON: () => ({}),
    };
    element.getBoundingClientRect = () => rect;
    return element;
  }

  it.each([
    {
      name: 'measures from the previous trigger to the new one',
      from: [0, 0, 100, 50],
      to: [200, 100, 100, 50],
      expected: { horizontal: 200, vertical: 100 },
    },
    {
      name: 'is negative when the new trigger is up and to the left',
      from: [200, 100, 100, 50],
      to: [0, 0, 100, 50],
      expected: { horizontal: -200, vertical: -100 },
    },
    {
      // Centers (50, 25) -> (20, 5); the top-left corners would give (10, 0).
      name: 'compares centers, not corners, of differently sized triggers',
      from: [0, 0, 100, 50],
      to: [10, 0, 20, 10],
      expected: { horizontal: -30, vertical: -20 },
    },
    {
      name: 'is zero for triggers that share a center',
      from: [0, 0, 100, 100],
      to: [25, 25, 50, 50],
      expected: { horizontal: 0, vertical: 0 },
    },
  ] satisfies Array<{
    name: string;
    from: [number, number, number, number];
    to: [number, number, number, number];
    expected: Offset;
  }>)('$name', ({ from, to, expected }) => {
    expect(
      calculateRelativePosition(createElementWithRect(...from), createElementWithRect(...to)),
    ).toEqual(expected);
  });
});

// Solid-only: tests of the hook itself. Upstream covers it through the Viewport parts.
describe('usePopupViewport', () => {
  type State = PopupStoreState<unknown> & { adaptiveOrigin: unknown };
  const selectors = {
    ...popupStoreSelectors,
    adaptiveOrigin: (state: State) => state.adaptiveOrigin,
  };

  function createStore() {
    return new ReactStore<State, PopupStoreContext<never>, typeof selectors>(
      { ...createInitialPopupStoreState(), adaptiveOrigin: undefined },
      createPopupStoreContext(),
      selectors,
    );
  }

  function createElementWithRect(left: number, top: number, width: number, height: number) {
    const element = document.createElement('button');
    element.getBoundingClientRect = () =>
      ({
        x: left,
        y: top,
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        toJSON: () => ({}),
      }) as DOMRect;
    return element;
  }

  function TestViewport(props: {
    store: ReturnType<typeof createStore>;
    side?: Side;
    children?: JSX.Element;
  }) {
    const viewport = usePopupViewport({
      store: props.store,
      get side() {
        return props.side ?? 'bottom';
      },
      get children() {
        return props.children;
      },
    });
    return (
      <div
        data-testid="viewport"
        data-transitioning={viewport.state.transitioning ? '' : undefined}
        data-activation-direction={viewport.state.activationDirection}
      >
        {viewport.children}
      </div>
    );
  }

  it('renders the children in the current container and registers the adaptive origin', () => {
    const store = createStore();
    const { unmount } = render(() => (
      <TestViewport store={store}>
        <span>content</span>
      </TestViewport>
    ));

    const current = screen.getByText('content').parentElement!;
    expect(current).toHaveAttribute('data-current');
    expect(screen.getByTestId('viewport').querySelector('[data-previous]')).toBe(null);
    expect(store.state.adaptiveOrigin).toBe(adaptiveOrigin);

    unmount();
    expect(store.state.adaptiveOrigin).toBe(undefined);
  });

  it('sizes the positioner to the popup when it mounts', () => {
    const store = createStore();
    const popup = document.createElement('div');
    const positioner = document.createElement('div');
    Object.defineProperty(popup, 'offsetWidth', { configurable: true, value: 120 });
    Object.defineProperty(popup, 'offsetHeight', { configurable: true, value: 80 });
    store.update({ open: true, mounted: true, popupElement: popup, positionerElement: positioner });

    render(() => <TestViewport store={store} side="top" />);

    expect(positioner.style.getPropertyValue('--positioner-width')).toBe('120px');
    expect(positioner.style.getPropertyValue('--positioner-height')).toBe('80px');
    expect(popup.style.getPropertyValue('--popup-width')).toBe('auto');
    // The measurement overrides are restored, and the popup stays anchored to its bottom edge.
    expect(popup.style.position).toBe('absolute');
    expect(popup.style.bottom).toBe('0px');
    expect(positioner.style.getPropertyValue('--available-width')).toBe('');
  });

  it('keeps the previous content while it transitions to a new trigger', async () => {
    const store = createStore();
    const first = createElementWithRect(0, 0, 40, 20);
    const second = createElementWithRect(200, 0, 40, 20);
    first.id = 'first';
    second.id = 'second';
    const [label, setLabel] = createSignal('one');
    store.update({
      open: true,
      mounted: true,
      activeTriggerElement: first,
      activeTriggerId: 'first',
    });

    render(() => (
      <TestViewport store={store}>
        <span>{label()}</span>
      </TestViewport>
    ));
    const viewport = screen.getByTestId('viewport');
    const firstContainer = viewport.querySelector('[data-current]');

    store.update({ activeTriggerElement: second, activeTriggerId: 'second' });
    setLabel('two');
    flush();

    expect(viewport).toHaveAttribute('data-transitioning');
    expect(viewport).toHaveAttribute('data-activation-direction', 'right ');
    const previous = viewport.querySelector('[data-previous]')!;
    expect(previous).toHaveTextContent('one');
    expect(previous).toHaveAttribute('inert');
    const current = viewport.querySelector('[data-current]')!;
    expect(current).toHaveTextContent('two');
    // The content key changed with the trigger, so the current container was remounted.
    expect(current).not.toBe(firstContainer);

    await waitFor(() => {
      expect(viewport.querySelector('[data-previous]')).toBe(null);
    });
    expect(viewport).not.toHaveAttribute('data-transitioning');
    expect(viewport.querySelector('[data-current]')).toBe(current);
  });
});
