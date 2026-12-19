// Port of packages/react/src/internals/useTransitionStatus.test.tsx (rewritten for Solid rendering).
import { expect, describe, it, vi, afterEach } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, flush } from 'test-utils';
import { AnimationFrame } from '../base-utils/useAnimationFrame';
import { useTransitionStatus } from './useTransitionStatus';

describe('useTransitionStatus', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function Test(props: { open: boolean }) {
    const { transitionStatus } = useTransitionStatus(() => props.open);
    return <div data-testid="status" data-status={transitionStatus() ?? 'none'} />;
  }

  // Upstream: `await act(async () => frame(0))`, which also renders the update React schedules
  // from the frame. The port applies it in a task after the frame (see `requestAfterFrame`).
  async function runFrame(frame: FrameRequestCallback) {
    frame(0);
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    flush();
  }

  function renderTest(initialOpen: boolean) {
    const [open, setOpen] = createSignal(initialOpen);
    render(() => <Test open={open()} />);
    return (value: boolean) => {
      setOpen(value);
      flush();
    };
  }

  it('does not request a frame for an element that mounts already open', () => {
    const requestSpy = vi.spyOn(AnimationFrame, 'request');

    renderTest(true);

    expect(screen.getByTestId('status')).toHaveAttribute('data-status', 'none');
    expect(requestSpy).not.toHaveBeenCalled();
  });

  it('clears the starting status on the next frame after opening', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(AnimationFrame, 'request').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });

    const setOpen = renderTest(false);
    setOpen(true);

    expect(screen.getByTestId('status')).toHaveAttribute('data-status', 'starting');
    expect(frames).toHaveLength(1);

    await runFrame(frames[0]);

    expect(screen.getByTestId('status')).toHaveAttribute('data-status', 'none');
  });

  it('clears a stale ending status when reopened before the exit settles', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(AnimationFrame, 'request').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });

    const setOpen = renderTest(true);
    setOpen(false);
    expect(screen.getByTestId('status')).toHaveAttribute('data-status', 'ending');

    setOpen(true);
    expect(frames).toHaveLength(1);

    await runFrame(frames[0]);

    expect(screen.getByTestId('status')).toHaveAttribute('data-status', 'none');
  });

  // Solid-only: covers the render-phase adjustments that the writable derived signal replaces.
  it('keeps the element mounted while ending and settles after setMounted(false)', () => {
    let api!: ReturnType<typeof useTransitionStatus>;
    const [open, setOpen] = createSignal(true);
    render(() => {
      api = useTransitionStatus(open);
      return null;
    });

    expect(api.mounted()).toBe(true);
    setOpen(false);
    flush();
    expect(api.mounted()).toBe(true);
    expect(api.transitionStatus()).toBe('ending');

    api.setMounted(false);
    flush();
    expect(api.mounted()).toBe(false);
    expect(api.transitionStatus()).toBe(undefined);
  });

  it('re-mounts when setMounted(false) is called while open', () => {
    let api!: ReturnType<typeof useTransitionStatus>;
    render(() => {
      api = useTransitionStatus(() => true);
      return null;
    });

    api.setMounted(false);
    flush();
    expect(api.mounted()).toBe(true);
    expect(api.transitionStatus()).toBe('starting');
  });

  it('goes through starting and idle with enableIdleState', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(AnimationFrame, 'request').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    let api!: ReturnType<typeof useTransitionStatus>;
    const [open, setOpen] = createSignal(false);
    render(() => {
      api = useTransitionStatus(open, true);
      return null;
    });

    setOpen(true);
    flush();
    expect(api.transitionStatus()).toBe('starting');

    await runFrame(frames.at(-1)!);
    expect(api.transitionStatus()).toBe('idle');
  });
});
