// Solid-only: no upstream counterpart. Upstream runs its transition-state suites in a real browser
// (`describe.skipIf(isJSDOM)`); jsdom has no CSS transitions or Web Animations. This stands in for
// one CSS transition so those suites can run under jsdom.

interface SimulatedTransitionOptions {
  /** Elements that carry the transition. */
  selector: string;
  /**
   * The transitioned style's value for an element. A transition starts whenever it changes
   * between two style computations (MutationObserver batches, or a `getAnimations()` call).
   * An element's first computed value never transitions, as in browsers.
   */
  computeStyle: (element: Element) => string;
  /** @default 10000 */
  duration?: number;
}

type SimulatedAnimation = Animation & { effect: { target: Element } };

/**
 * Installs `Element.prototype.getAnimations` and `document.getAnimations` backed by a simulated CSS
 * transition. Starting a transition while one runs cancels the running one (its `finished` promise
 * rejects with an `AbortError`), like a reversed CSS transition; removing the element cancels its
 * transition. `animation.finish()` resolves `finished`, after which the element has no animations.
 * Returns a function that restores the previous globals.
 */
export function simulateCssTransitions(options: SimulatedTransitionOptions) {
  const duration = options.duration ?? 10000;
  const computed = new WeakMap<Element, string>();
  const running = new Map<Element, SimulatedAnimation>();

  function remove(animation: SimulatedAnimation) {
    if (running.get(animation.effect.target) === animation) {
      running.delete(animation.effect.target);
    }
  }

  function createAnimation(target: Element) {
    let resolveFinished!: (animation: Animation) => void;
    let rejectFinished!: (reason: unknown) => void;
    const finished = new Promise<Animation>((resolve, reject) => {
      resolveFinished = resolve;
      rejectFinished = reject;
    });
    // A canceled transition's rejection is expected; avoid an unhandled rejection.
    finished.catch(() => {});

    const animation = {
      effect: {
        target,
        pseudoElement: null,
        getTiming: () => ({ duration, iterations: 1 }),
      },
      pending: false,
      playState: "running" as AnimationPlayState,
      finished,
      finish() {
        if (animation.playState !== "running") {
          return;
        }
        animation.playState = "finished";
        remove(animation as unknown as SimulatedAnimation);
        resolveFinished(animation as unknown as Animation);
      },
      cancel() {
        if (animation.playState !== "running") {
          return;
        }
        animation.playState = "idle";
        remove(animation as unknown as SimulatedAnimation);
        rejectFinished(
          new DOMException("The animation was aborted", "AbortError"),
        );
      },
    };
    return animation as unknown as SimulatedAnimation;
  }

  function computeStyles() {
    running.forEach((animation, element) => {
      if (!element.isConnected) {
        animation.cancel();
      }
    });
    document.querySelectorAll(options.selector).forEach((element) => {
      const value = options.computeStyle(element);
      if (!computed.has(element)) {
        computed.set(element, value);
        return;
      }
      if (computed.get(element) !== value) {
        computed.set(element, value);
        running.get(element)?.cancel();
        running.set(element, createAnimation(element));
      }
    });
  }

  const observer = new MutationObserver(computeStyles);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
  });

  const originalElementGetAnimations = Object.getOwnPropertyDescriptor(
    Element.prototype,
    "getAnimations",
  );
  const originalDocumentGetAnimations = Object.getOwnPropertyDescriptor(
    document,
    "getAnimations",
  );

  Element.prototype.getAnimations = function getAnimations(this: Element) {
    computeStyles();
    const animation = running.get(this);
    return animation ? [animation] : [];
  };
  document.getAnimations = () => {
    computeStyles();
    return Array.from(running.values());
  };

  return function restore() {
    observer.disconnect();
    running.forEach((animation) => animation.cancel());
    if (originalElementGetAnimations) {
      Object.defineProperty(
        Element.prototype,
        "getAnimations",
        originalElementGetAnimations,
      );
    } else {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
    }
    if (originalDocumentGetAnimations) {
      Object.defineProperty(
        document,
        "getAnimations",
        originalDocumentGetAnimations,
      );
    } else {
      Reflect.deleteProperty(document, "getAnimations");
    }
  };
}
