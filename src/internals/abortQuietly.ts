// Solid-only: no upstream counterpart. Upstream calls `abortController.abort()` at these sites.
// `abort()` without a reason creates a fresh `DOMException`, which captures a stack trace. Solid
// disposes owners recursively, so a cleanup that aborts during an unmount runs deep in the stack
// (about 76 frames in the bench form, against React's 18), and the capture dominated unmount time.
// No caller reads `signal.reason`, so one shared reason keeps the behaviour and skips the capture.

let abortReason: DOMException | undefined;

/**
 * Aborts `controller` with a shared `AbortError` reason.
 */
export function abortQuietly(controller: AbortController | null | undefined): void {
  if (controller) {
    controller.abort((abortReason ??= new DOMException('The operation was aborted.', 'AbortError')));
  }
}
