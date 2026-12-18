// Port of packages/react/src/internals/useAnimationsFinished.test.tsx (rewritten for Solid
// rendering). The real-`element.animate()` cases upstream runs in browsers only are not ported.
import { afterEach, expect, vi, describe, it } from 'vitest';
import { onSettled, Show } from 'solid-js';
import { render, screen, waitFor } from 'test-utils';
import { signal } from '../base-utils/signal';
import { useAnimationsFinished } from './useAnimationsFinished';

const mockedAnimations = new Map<Element, () => Animation[]>();

afterEach(() => {
  mockedAnimations.clear();
  Reflect.deleteProperty(document, 'getAnimations');
});

async function flushMicrotasks() {
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

/**
 * Mocks the element's animations. Elements checked in the same frame can be looked up through
 * `document.getAnimations()`, so it returns the mocked animations too.
 */
function mockAnimations(element: Element, getAnimations: () => Animation[]) {
  element.getAnimations = getAnimations;
  mockedAnimations.set(element, getAnimations);
  document.getAnimations = () =>
    Array.from(mockedAnimations, ([target, getTargetAnimations]) =>
      getTargetAnimations().map(
        (animation) =>
          ({ ...animation, effect: { ...animation.effect, target } }) as unknown as Animation,
      ),
    ).flat();
}

function createAnimation(iterations = 1, duration = 1) {
  let resolveFinished!: () => void;
  let rejectFinished!: () => void;

  const finished = new Promise<void>((resolve, reject) => {
    resolveFinished = resolve;
    rejectFinished = reject;
  });

  return {
    animation: {
      finished,
      effect: { getTiming: () => ({ duration, iterations }) },
      pending: false,
      playState: 'running',
    } as unknown as Animation,
    finish: resolveFinished,
    cancel: rejectFinished,
  };
}

interface TestProps {
  getAnimations: () => Animation[];
  onFinished: () => void;
  signal?: AbortSignal;
  batch?: boolean;
}

function Test(props: TestProps) {
  const ref = { current: null as HTMLDivElement | null };
  const runOnceAnimationsFinish = useAnimationsFinished(ref, false, () => props.batch);

  onSettled(() => {
    runOnceAnimationsFinish(props.onFinished, props.signal ?? null);
  });

  return (
    <div
      ref={(element) => {
        ref.current = element;
        mockAnimations(element, props.getAnimations);
      }}
    />
  );
}

function withAnimationsEnabled(fn: () => Promise<void>) {
  return async () => {
    const animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
    try {
      await fn();
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
    }
  };
}

describe('useAnimationsFinished', () => {
  it.each(['finish', 'cancel'] as const)(
    'ignores infinite animations when a finite animation completes via %s',
    (completion) =>
      withAnimationsEnabled(async () => {
        const finite = createAnimation();
        const infinite = createAnimation(Infinity);
        const onFinished = vi.fn();
        let animations = [finite.animation, infinite.animation];
        const getAnimations = vi.fn(() => animations);

        render(() => <Test getAnimations={getAnimations} onFinished={onFinished} />);
        await waitFor(() => expect(getAnimations).toHaveBeenCalled());
        expect(onFinished).not.toHaveBeenCalled();

        animations = [infinite.animation];
        finite[completion]();
        await flushMicrotasks();

        await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
      })(),
  );

  it.each([
    ['iteration count', Infinity, 1],
    ['duration', 1, Infinity],
  ] as const)(
    'finishes when the element only has an animation with an infinite %s',
    (_timing, iterations, duration) =>
      withAnimationsEnabled(async () => {
        const infinite = createAnimation(iterations, duration);
        const onFinished = vi.fn();

        render(() => <Test getAnimations={() => [infinite.animation]} onFinished={onFinished} />);
        await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
      })(),
  );

  it(
    'waits for a replacement animation after an animation is canceled',
    withAnimationsEnabled(async () => {
      const initialAnimation = createAnimation();
      const replacementAnimation = createAnimation();
      const infiniteAnimation = createAnimation(Infinity);
      const onFinished = vi.fn();
      let animations: Animation[] = [initialAnimation.animation, infiniteAnimation.animation];
      let getAnimationsCallCount = 0;

      render(() => (
        <Test
          getAnimations={() => {
            getAnimationsCallCount += 1;
            return animations;
          }}
          onFinished={onFinished}
        />
      ));

      await waitFor(() => {
        expect(getAnimationsCallCount).toBeGreaterThan(0);
      });

      animations = [replacementAnimation.animation, infiniteAnimation.animation];
      initialAnimation.cancel();
      await flushMicrotasks();

      expect(onFinished).not.toHaveBeenCalled();

      animations = [];
      replacementAnimation.finish();
      await flushMicrotasks();

      expect(onFinished).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'finishes when a canceled animation has no replacement',
    withAnimationsEnabled(async () => {
      const initialAnimation = createAnimation();
      const onFinished = vi.fn();
      let animations: Animation[] = [initialAnimation.animation];
      let getAnimationsCallCount = 0;

      render(() => (
        <Test
          getAnimations={() => {
            getAnimationsCallCount += 1;
            return animations;
          }}
          onFinished={onFinished}
        />
      ));

      await waitFor(() => {
        expect(getAnimationsCallCount).toBeGreaterThan(0);
      });

      animations = [];
      initialAnimation.cancel();
      await flushMicrotasks();

      expect(onFinished).toHaveBeenCalledTimes(1);
    }),
  );

  it(
    'batches opted-in callbacks that finish in the same microtask into one flush',
    withAnimationsEnabled(async () => {
      const first = createAnimation();
      const second = createAnimation();
      const getAnimationsCallCounts = [0, 0];

      function Item(props: { index: number; animation: Animation }) {
        const ref = { current: null as HTMLDivElement | null };
        const runOnceAnimationsFinish = useAnimationsFinished(ref, false, true);
        const [mounted, setMounted] = signal(true);

        onSettled(() => {
          runOnceAnimationsFinish(() => setMounted(false));
        });

        return (
          <Show when={mounted()}>
            <div
              data-testid={`item-${props.index}`}
              ref={(element) => {
                ref.current = element;
                mockAnimations(element, () => {
                  getAnimationsCallCounts[props.index] += 1;
                  return [props.animation];
                });
              }}
            />
          </Show>
        );
      }

      render(() => (
        <>
          <Item index={0} animation={first.animation} />
          <Item index={1} animation={second.animation} />
        </>
      ));

      await waitFor(() => {
        expect(getAnimationsCallCounts[0]).toBeGreaterThan(0);
      });
      await waitFor(() => {
        expect(getAnimationsCallCounts[1]).toBeGreaterThan(0);
      });

      first.finish();
      second.finish();
      await flushMicrotasks();

      // Both writes land in the single `flush()` the batch runs; no test flush in between.
      expect(screen.queryByTestId('item-0')).toBeNull();
      expect(screen.queryByTestId('item-1')).toBeNull();
    }),
  );

  it(
    'skips a callback whose signal aborts while the batch is flushing',
    withAnimationsEnabled(async () => {
      const first = createAnimation();
      const second = createAnimation();
      const secondController = new AbortController();
      const onFirstFinished = vi.fn(() => secondController.abort());
      const onSecondFinished = vi.fn();
      const firstGetAnimations = vi.fn(() => [first.animation]);
      const secondGetAnimations = vi.fn(() => [second.animation]);

      render(() => (
        <>
          <Test batch getAnimations={firstGetAnimations} onFinished={onFirstFinished} />
          <Test
            batch
            getAnimations={secondGetAnimations}
            onFinished={onSecondFinished}
            signal={secondController.signal}
          />
        </>
      ));

      await waitFor(() => {
        expect(firstGetAnimations).toHaveBeenCalled();
      });
      await waitFor(() => {
        expect(secondGetAnimations).toHaveBeenCalled();
      });

      first.finish();
      second.finish();
      await flushMicrotasks();

      expect(onFirstFinished).toHaveBeenCalledTimes(1);
      expect(onSecondFinished).not.toHaveBeenCalled();
    }),
  );

  it('runs the callback right away when animations are disabled', () => {
    const animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    try {
      const onFinished = vi.fn();
      render(() => <Test getAnimations={() => []} onFinished={onFinished} />);
      expect(onFinished).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
    }
  });

  it('reads an accessor element on each call', () => {
    const animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    try {
      let element: Element | null = null;
      let run!: ReturnType<typeof useAnimationsFinished>;
      render(() => {
        run = useAnimationsFinished(() => element);
        return null;
      });
      const onFinished = vi.fn();
      run(onFinished);
      expect(onFinished).not.toHaveBeenCalled();

      element = document.createElement('div');
      run(onFinished);
      expect(onFinished).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
    }
  });
});
