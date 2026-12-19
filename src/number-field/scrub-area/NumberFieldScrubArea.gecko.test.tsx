// Port of packages/react/src/number-field/scrub-area/NumberFieldScrubArea.gecko.test.tsx
// Solid: runs in jsdom with the Pointer Lock API mocked (upstream skips jsdom).
import { screen } from 'test-utils';
import { render, act, createClock } from '../test-utils';
import { NumberField } from '../index';
import { expect, vi, it, describe, beforeEach, afterEach } from 'vitest';
import { platform } from '../../base-utils/platform';

vi.mock('../../base-utils/platform', async () => {
  const actual =
    await vi.importActual<typeof import('../../base-utils/platform')>('../../base-utils/platform');

  return {
    ...actual,
    platform: {
      ...actual.platform,
      engine: { ...actual.platform.engine, gecko: true },
    },
  };
});

// Scrubbing relies on real pointer movement, which only the Chromium/Firefox runners provide.
describe.skipIf(platform.engine.webkit)('<NumberField.ScrubArea /> on Gecko', () => {
  const clock = createClock();

  clock.withFakeTimers();

  // Solid: jsdom has no Pointer Lock API, so it is mocked.
  beforeEach(() => {
    (HTMLElement.prototype as any).requestPointerLock = () => Promise.resolve();
    (document as any).exitPointerLock = () => {};
  });
  afterEach(() => {
    delete (HTMLElement.prototype as any).requestPointerLock;
    delete (document as any).exitPointerLock;
  });

  it('delays releasing the pointer lock so soft clicks are not swallowed', async () => {
    const onValueCommitted = vi.fn();

    render(() => <NumberField.Root defaultValue={0} data-testid="root" onValueCommitted={onValueCommitted}>
        <NumberField.Input />
        <NumberField.ScrubArea data-testid="scrub-area">
          <NumberField.ScrubAreaCursor />
        </NumberField.ScrubArea>
      </NumberField.Root>,
    );

    const scrubArea = screen.getByTestId('scrub-area');
    const root = screen.getByTestId('root');
    const box = scrubArea.getBoundingClientRect();

    await act(async () => {
      scrubArea.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          clientX: box.left + box.width / 2,
          clientY: box.top + box.height / 2,
        }),
      );
      scrubArea.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, movementX: 10, movementY: 0 }),
      );
    });

    expect(screen.getByRole('textbox')).toHaveValue('10');

    await act(async () => {
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    });

    // Firefox needs the pointer lock to outlive the release, so the scrub is still open here.
    expect(onValueCommitted).not.toHaveBeenCalled();
    expect(root).toHaveAttribute('data-scrubbing');

    await act(async () => {
      clock.tick(20);
    });

    expect(onValueCommitted.mock.calls.length).toBe(1);
    expect(onValueCommitted.mock.lastCall?.[0]).toBe(10);
    expect(root).not.toHaveAttribute('data-scrubbing');
  });
});
