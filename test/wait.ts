// Port of packages/react/test/wait.ts
// Solid: `wait` flushes after the timeout, like `wait` in `popupConformanceTests` (upstream's
// waits run inside React's act environment, which commits pending updates).
import { flush } from './utils';

/**
 * Waits for the specified number of milliseconds.
 */
export async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  flush();
}

/**
 * Waits for a single animation frame.
 */
export async function waitSingleFrame(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
  flush();
}
