// Port of packages/react/src/avatar/fallback/AvatarFallback.test.tsx
// Solid: rendered with `test-utils`; `setProps` becomes a signal and the mocked hook returns an
// accessor. The browser-only
// "regression" group needs real image loads and is covered by the Image tests' mock.
import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Avatar } from '..';
import { useImageLoadingStatus } from '../image/useImageLoadingStatus';
import type { ImageLoadingStatus } from '../root/AvatarRoot';
import { describeConformance } from '../../../test/describeConformance';

vi.mock('../image/useImageLoadingStatus');

function mockLoadingStatus(getStatus: (src: string | undefined) => ImageLoadingStatus) {
  (useImageLoadingStatus as Mock).mockImplementation((src: () => string | undefined) => [
    () => getStatus(src()),
    () => {},
  ]);
}

describe('<Avatar.Fallback />', () => {
  describeConformance((props) => <Avatar.Fallback {...props} />, () => ({
    render: (node) => {
      return render(() => <Avatar.Root>{node()}</Avatar.Root>);
    },
    refInstanceof: window.HTMLSpanElement,
  }));

  beforeEach(() => {
    mockLoadingStatus(() => 'idle');
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('renders a span and forwards the ref', () => {
    let element: HTMLSpanElement | undefined;
    render(() => (
      <Avatar.Root>
        <Avatar.Fallback data-testid="fallback" ref={(el) => (element = el)} />
      </Avatar.Root>
    ));
    expect(screen.getByTestId('fallback').tagName).toBe('SPAN');
    expect(element).toBe(screen.getByTestId('fallback'));
  });

  it('should not render the children if the image loaded', async () => {
    mockLoadingStatus(() => 'loaded');

    render(() => (
      <Avatar.Root>
        <Avatar.Image />
        <Avatar.Fallback data-testid="fallback" />
      </Avatar.Root>
    ));

    await waitFor(() => {
      expect(screen.queryByTestId('fallback')).toBe(null);
    });
  });

  it('should render the fallback if the image fails to load', async () => {
    mockLoadingStatus(() => 'error');

    render(() => (
      <Avatar.Root>
        <Avatar.Image />
        <Avatar.Fallback>AC</Avatar.Fallback>
      </Avatar.Root>
    ));

    await waitFor(() => {
      expect(screen.queryByText('AC')).not.toBe(null);
    });
  });

  it('shows the fallback when a loaded image is unmounted', async () => {
    mockLoadingStatus(() => 'loaded');

    function Test() {
      const [showImage, setShowImage] = createSignal(true);

      return (
        <div>
          <button onClick={() => setShowImage(false)}>Hide image</button>
          <Avatar.Root>
            <Show when={showImage()}>
              <Avatar.Image data-testid="image" src="avatar.png" />
            </Show>
            <Avatar.Fallback data-testid="fallback">AC</Avatar.Fallback>
          </Avatar.Root>
        </div>
      );
    }

    render(() => <Test />);

    await waitFor(() => {
      expect(screen.queryByTestId('fallback')).toBe(null);
    });
    expect(screen.getByTestId('image')).not.toBe(null);

    fireEvent.click(screen.getByText('Hide image'));

    await waitFor(() => {
      expect(screen.getByTestId('fallback')).not.toBe(null);
    });
    expect(screen.queryByTestId('image')).toBe(null);
  });

  describe('prop: delay', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('shows the fallback when the delay has elapsed', () => {
      render(() => (
        <Avatar.Root>
          <Avatar.Image />
          <Avatar.Fallback delay={100}>AC</Avatar.Fallback>
        </Avatar.Root>
      ));

      expect(screen.queryByText('AC')).toBe(null);

      vi.advanceTimersByTime(100);
      flush();

      expect(screen.queryByText('AC')).not.toBe(null);
    });

    it('shows the fallback immediately when delay is 0', () => {
      mockLoadingStatus(() => 'error');

      render(() => (
        <Avatar.Root>
          <Avatar.Image />
          <Avatar.Fallback delay={0}>AC</Avatar.Fallback>
        </Avatar.Root>
      ));

      // No timers are advanced: `delay={0}` must render synchronously on mount.
      expect(screen.queryByText('AC')).not.toBe(null);
    });

    it('shows the fallback when delay changes to 0', () => {
      mockLoadingStatus(() => 'error');
      const [delay, setDelay] = createSignal<number | undefined>(100);

      render(() => (
        <Avatar.Root>
          <Avatar.Image />
          <Avatar.Fallback delay={delay()}>AC</Avatar.Fallback>
        </Avatar.Root>
      ));

      expect(screen.queryByText('AC')).toBe(null);

      setDelay(0);
      flush();

      expect(screen.queryByText('AC')).not.toBe(null);
    });

    it('keeps the fallback visible when delay changes from undefined to a number', () => {
      mockLoadingStatus(() => 'error');
      const [delay, setDelay] = createSignal<number | undefined>(undefined);

      render(() => (
        <Avatar.Root>
          <Avatar.Image />
          <Avatar.Fallback delay={delay()}>AC</Avatar.Fallback>
        </Avatar.Root>
      ));

      expect(screen.queryByText('AC')).not.toBe(null);

      setDelay(100);
      flush();

      expect(screen.queryByText('AC')).not.toBe(null);
    });

    it('keeps the fallback visible across a number -> undefined -> number delay change', () => {
      mockLoadingStatus(() => 'error');
      const [delay, setDelay] = createSignal<number | undefined>(100);

      render(() => (
        <Avatar.Root>
          <Avatar.Image />
          <Avatar.Fallback delay={delay()}>AC</Avatar.Fallback>
        </Avatar.Root>
      ));

      // Fallback is hidden until the delay elapses.
      expect(screen.queryByText('AC')).toBe(null);

      // Removing the delay before it elapses shows the fallback immediately.
      setDelay(undefined);
      flush();
      expect(screen.queryByText('AC')).not.toBe(null);

      // Restoring the delay must not re-hide the already-visible fallback.
      setDelay(100);
      flush();
      expect(screen.queryByText('AC')).not.toBe(null);
    });
  });

  it('keeps fallback mounted and image unmounted while the image is loading', () => {
    mockLoadingStatus((src) => (src ? 'loading' : 'error'));

    function Test() {
      const [showImage, setShowImage] = createSignal(false);

      return (
        <div>
          <button onClick={() => setShowImage(true)}>Show image</button>
          <Avatar.Root>
            <Avatar.Image data-testid="image" src={showImage() ? 'avatar.png' : undefined} />
            <Avatar.Fallback data-testid="fallback">AC</Avatar.Fallback>
          </Avatar.Root>
        </div>
      );
    }

    render(() => <Test />);

    expect(screen.queryByTestId('image')).toBe(null);
    expect(screen.getByTestId('fallback')).not.toBe(null);

    fireEvent.click(screen.getByText('Show image'));

    expect(screen.queryByTestId('image')).toBe(null);
    expect(screen.getByTestId('fallback')).not.toBe(null);
  });
});
