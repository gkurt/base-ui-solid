// Solid-only test: upstream covers ItemIndicator through its wrappers' tests.
import { expect, describe, it, beforeEach, afterEach } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, flush, waitFor } from 'test-utils';
import { ItemIndicator } from './ItemIndicator';

describe('ItemIndicator', () => {
  let animationsDisabled: boolean;
  beforeEach(() => {
    animationsDisabled = globalThis.BASE_UI_ANIMATIONS_DISABLED;
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });
  afterEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = animationsDisabled;
  });

  it('renders an aria-hidden span with the default check mark', () => {
    let refEl: HTMLSpanElement | undefined;
    render(() => (
      <ItemIndicator selected data-testid="indicator" ref={(el: HTMLSpanElement) => (refEl = el)} />
    ));
    const indicator = screen.getByTestId('indicator');
    expect(indicator.tagName).toBe('SPAN');
    expect(indicator).toHaveAttribute('aria-hidden', 'true');
    expect(indicator).toHaveTextContent('✔️');
    expect(refEl).toBe(indicator);
  });

  it('marks the exit with data-ending-style until the exit animation finishes', async () => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const animation = {
      finished,
      effect: { getTiming: () => ({ duration: 1, iterations: 1 }) },
    } as unknown as Animation;

    const [selected, setSelected] = createSignal(true);
    render(() => (
      <ItemIndicator
        selected={selected()}
        data-testid="indicator"
        ref={(el: HTMLSpanElement) => {
          el.getAnimations = () => [animation];
        }}
      />
    ));
    const indicator = screen.getByTestId('indicator');
    expect(indicator).not.toHaveAttribute('data-ending-style');

    setSelected(false);
    flush();
    expect(indicator).toHaveAttribute('data-ending-style');

    await new Promise((resolve) => {
      requestAnimationFrame(resolve);
    });
    finish();
    await waitFor(() => expect(indicator).not.toHaveAttribute('data-ending-style'));
  });
});
