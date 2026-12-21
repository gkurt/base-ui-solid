// Port of packages/react/src/avatar/image/AvatarImage.test.tsx
// Solid: rendered with `test-utils`; `rerender`/`useState` become signals; `user.click` becomes
// `fireEvent.click`; image attributes use their DOM names (`srcset`, `crossorigin`,
// `referrerpolicy`); `render={<img />}` becomes a render function, and a re-render that passes a
// new element with a different `className` becomes a render function reading a signal.
// The server-rendering cases render AvatarImage.fixtures.tsx on the server.
// Dropped:
// - 'resets the status when a rendered image changes source': it relies on React re-rendering a new
//   `render` element whose own `src` changed, which reruns the status effect. A Solid `render` is
//   read once and is an opaque function, so there is no new element to observe.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignal, omit } from 'solid-js';
import { fireEvent, flush, render, renderToString, screen, wait, waitFor } from 'test-utils';
import { DefaultAvatar, KeepMountedAvatar } from './AvatarImage.fixtures';
import { Avatar } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

type MockImage = {
  complete: boolean;
  naturalWidth: number;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  referrerPolicy: string;
  crossOrigin: string | null;
  sizes: string;
  src: string;
  srcset: string;
};

// 1x1 transparent PNG
const TRANSPARENT_IMAGE_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/**
 * When `completeOnSet` is true, simulates cached-image behavior: setting a
 * source immediately marks the image as complete before an async load event.
 */
function mockImageLoading({ completeOnSet = false, naturalWidth = 100 } = {}) {
  const OriginalImage = window.Image;
  const images: MockImage[] = [];

  window.Image = function MockImage() {
    let srcValue = '';
    let srcSetValue = '';
    const obj: MockImage = {
      complete: false,
      naturalWidth: 0,
      onload: null,
      onerror: null,
      referrerPolicy: '',
      crossOrigin: null,
      sizes: '',
      get src() {
        return srcValue;
      },
      set src(value: string) {
        srcValue = value;
        if (completeOnSet) {
          obj.complete = true;
          obj.naturalWidth = naturalWidth;
        }
      },
      get srcset() {
        return srcSetValue;
      },
      set srcset(value: string) {
        srcSetValue = value;
        if (completeOnSet) {
          obj.complete = true;
          obj.naturalWidth = naturalWidth;
        }
      },
    };
    images.push(obj);
    return obj;
  } as unknown as typeof window.Image;

  return {
    images,
    restore() {
      window.Image = OriginalImage;
    },
  };
}

describe('<Avatar.Image />', () => {
  let restoreImage: () => void;

  function installImageMock(options?: Parameters<typeof mockImageLoading>[0]) {
    restoreImage();
    const imageMock = mockImageLoading(options);
    restoreImage = imageMock.restore;
    return imageMock;
  }

  beforeEach(() => {
    restoreImage = mockImageLoading({ completeOnSet: true }).restore;
  });

  afterEach(() => {
    restoreImage();
  });

  describeConformance((props) => <Avatar.Image src="test.png" {...props} />, () => ({
    render: (node) => {
      return render(() => <Avatar.Root>{node()}</Avatar.Root>);
    },
    refInstanceof: window.HTMLImageElement,
  }));

  it.skipIf(!isJSDOM)('passes native image props to the rendered image', () => {
    render(() => (
      <Avatar.Root>
        <Avatar.Image
          crossorigin="anonymous"
          data-testid="image"
          referrerpolicy="no-referrer"
          sizes="48px"
          src="avatar.png"
          srcset="avatar.png 1x, avatar@2x.png 2x"
        />
      </Avatar.Root>
    ));

    const image = screen.getByTestId('image');
    expect(image).toHaveAttribute('crossorigin', 'anonymous');
    expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(image).toHaveAttribute('sizes', '48px');
    expect(image).toHaveAttribute('srcset', 'avatar.png 1x, avatar@2x.png 2x');
  });

  it.skipIf(!isJSDOM)('shows the image when only srcSet is provided', () => {
    render(() => (
      <Avatar.Root>
        <Avatar.Image data-testid="image" sizes="48px" srcset="avatar.png 1x" />
        <Avatar.Fallback>JD</Avatar.Fallback>
      </Avatar.Root>
    ));

    expect(screen.getByTestId('image')).toHaveAttribute('srcset', 'avatar.png 1x');
    expect(screen.queryByText('JD')).toBe(null);
  });

  it.skipIf(!isJSDOM)('passes responsive image props to the loading probe', () => {
    const imageMock = installImageMock();

    render(() => (
      <Avatar.Root>
        <Avatar.Image sizes="48px" src="fallback.png" srcset="avatar.png 1x, avatar@2x.png 2x" />
      </Avatar.Root>
    ));

    expect(imageMock.images[0].sizes).toBe('48px');
    expect(imageMock.images[0].srcset).toBe('avatar.png 1x, avatar@2x.png 2x');
    expect(imageMock.images[0].src).toBe('fallback.png');
  });

  describe.skipIf(!isJSDOM)('prop: onLoadingStatusChange', () => {
    it('fires when the image loads', async () => {
      const imageMock = installImageMock();
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image src="avatar.png" onLoadingStatusChange={onLoadingStatusChange} />
        </Avatar.Root>
      ));

      await waitFor(() => {
        expect(onLoadingStatusChange).toHaveBeenCalledWith('loading');
      });

      imageMock.images.at(-1)?.onload?.();
      flush();

      await waitFor(() => {
        expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual([
          'loading',
          'loaded',
        ]);
      });
    });

    it('fires when the image errors', async () => {
      const imageMock = installImageMock();
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image src="avatar.png" onLoadingStatusChange={onLoadingStatusChange} />
        </Avatar.Root>
      ));

      await waitFor(() => {
        expect(onLoadingStatusChange).toHaveBeenCalledWith('loading');
      });

      imageMock.images.at(-1)?.onerror?.();
      flush();

      await waitFor(() => {
        expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual([
          'loading',
          'error',
        ]);
      });
    });

    it('fires for cached image errors without emitting idle', async () => {
      installImageMock({ completeOnSet: true, naturalWidth: 0 });
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image src="avatar.png" onLoadingStatusChange={onLoadingStatusChange} />
        </Avatar.Root>
      ));

      await waitFor(() => {
        expect(onLoadingStatusChange).toHaveBeenCalledWith('error');
      });

      expect(onLoadingStatusChange).not.toHaveBeenCalledWith('idle');
    });
  });

  describe('prop: keepMounted', () => {
    it.skipIf(!isJSDOM)('mounts the image while loading without preloading it', () => {
      const imageMock = installImageMock();

      render(() => (
        <Avatar.Root>
          <Avatar.Image data-testid="image" keepMounted src="avatar.png" />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      expect(screen.getByTestId('image')).toHaveAttribute('src', 'avatar.png');
      expect(screen.getByText('JD')).not.toBe(null);
      expect(imageMock.images.length).toBe(0);
    });

    it.skipIf(!isJSDOM)('derives the status from the rendered element load event', async () => {
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            src="avatar.png"
            onLoadingStatusChange={onLoadingStatusChange}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      fireEvent.load(screen.getByTestId('image'));

      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });
      expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual([
        'loading',
        'loaded',
      ]);
    });

    it.skipIf(!isJSDOM)('keeps the image mounted when it fails to load', async () => {
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            src="avatar.png"
            onLoadingStatusChange={onLoadingStatusChange}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      fireEvent.error(screen.getByTestId('image'));

      await waitFor(() => {
        expect(onLoadingStatusChange).toHaveBeenCalledWith('error');
      });
      expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual([
        'loading',
        'error',
      ]);
      expect(screen.getByTestId('image')).not.toBe(null);
      expect(screen.getByText('JD')).not.toBe(null);
    });

    it.skipIf(!isJSDOM)('calls the user onError handler', async () => {
      const onError = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image data-testid="image" keepMounted src="avatar.png" onError={onError} />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      fireEvent.error(screen.getByTestId('image'));

      await waitFor(() => {
        expect(onError).toHaveBeenCalledTimes(1);
      });
      expect(screen.getByText('JD')).not.toBe(null);
    });

    it.skipIf(!isJSDOM)('calls the user onLoad handler', async () => {
      const onLoad = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image data-testid="image" keepMounted src="avatar.png" onLoad={onLoad} />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      fireEvent.load(screen.getByTestId('image'));

      await waitFor(() => {
        expect(onLoad).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });
    });

    it.skipIf(!isJSDOM)('lets a user handler prevent the status update', () => {
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            onLoad={(event) => event.preventBaseUIHandler()}
            onLoadingStatusChange={onLoadingStatusChange}
            src="avatar.png"
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      fireEvent.load(screen.getByTestId('image'));

      expect(screen.getByTestId('image')).toHaveAttribute('data-loading');
      expect(screen.getByText('JD')).not.toBe(null);
      expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual(['loading']);
    });

    it.skipIf(!isJSDOM)('resets the status when the src prop changes', async () => {
      const onLoadingStatusChange = vi.fn();
      const [src, setSrc] = createSignal('avatar-1.png');

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            src={src()}
            onLoadingStatusChange={onLoadingStatusChange}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      fireEvent.load(screen.getByTestId('image'));

      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });
      onLoadingStatusChange.mockClear();

      setSrc('avatar-2.png');
      flush();

      await waitFor(() => {
        expect(onLoadingStatusChange).toHaveBeenCalledWith('loading');
      });
      expect(screen.getByText('JD')).not.toBe(null);
    });

    it.skipIf(isJSDOM)(
      'renders the image in the server HTML and resolves cached images on hydration',
      async () => {
        // Restore real Image so this test exercises actual browser caching
        restoreImage();
        restoreImage = () => {};

        // Pre-load so the browser cache has the decoded image
        await new Promise<void>((resolve, reject) => {
          const img = new window.Image();
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to preload test image'));
          img.src = TRANSPARENT_IMAGE_DATA_URI;
        });

        const { hydrate } = await renderToString(KeepMountedAvatar, {
          src: TRANSPARENT_IMAGE_DATA_URI,
          alt: 'Jane Doe',
        });

        // Unlike the default mode, the image is part of the server HTML, so the
        // browser loads it before hydration. Until hydration resolves the status,
        // the fallback owns the accessible name and the image is aria-hidden.
        expect(screen.getByTestId('image')).toHaveAttribute('src', TRANSPARENT_IMAGE_DATA_URI);
        expect(screen.getByTestId('image')).toHaveAttribute('aria-hidden', 'true');
        expect(screen.queryByRole('img')).toBe(null);
        expect(screen.getByText('JD')).toBeVisible();
        await waitFor(() => {
          expect((screen.getByTestId('image') as HTMLImageElement).complete).toBe(true);
        });

        hydrate();

        // Hydration sees `image.complete` and resolves the status before paint, so the
        // fallback is removed without a flash.
        expect(screen.getByRole('img', { name: 'Jane Doe' })).toHaveAttribute(
          'src',
          TRANSPARENT_IMAGE_DATA_URI,
        );
        expect(screen.getByTestId('image')).not.toHaveAttribute('aria-hidden');
        expect(screen.queryByText('JD')).toBe(null);
      },
    );

    it.skipIf(isJSDOM)('loads the image without a detached preload', async () => {
      // Fail the test if the detached preload is used
      restoreImage();
      const OriginalImage = window.Image;
      const constructed: unknown[] = [];
      class TrackedImage extends OriginalImage {
        constructor(...args: []) {
          super(...args);
          constructed.push(this);
        }
      }
      window.Image = TrackedImage as typeof window.Image;
      restoreImage = () => {
        window.Image = OriginalImage;
      };

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            src={TRANSPARENT_IMAGE_DATA_URI}
            alt="Jane Doe"
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });
      expect(screen.getByTestId('image')).toHaveAttribute('src', TRANSPARENT_IMAGE_DATA_URI);
      expect(constructed.length).toBe(0);
    });

    it.skipIf(isJSDOM)('reports an error when there is no source', () => {
      restoreImage();
      restoreImage = () => {};
      const onLoadingStatusChange = vi.fn();

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            onLoadingStatusChange={onLoadingStatusChange}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      // A source-less image is `complete` with `naturalWidth === 0`, which the
      // layout effect resolves to `error` without waiting for an event.
      expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual(['error']);
      expect(screen.getByText('JD')).not.toBe(null);
    });

    it.skipIf(isJSDOM)('preserves loaded status when the render element changes', async () => {
      restoreImage();
      restoreImage = () => {};
      const onLoadingStatusChange = vi.fn();
      const [className, setClassName] = createSignal('initial');

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            keepMounted
            onLoadingStatusChange={onLoadingStatusChange}
            render={(props) => (
              <img
                alt=""
                data-testid="image"
                src={TRANSPARENT_IMAGE_DATA_URI}
                {...props}
                class={className()}
              />
            )}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });
      onLoadingStatusChange.mockClear();

      setClassName('updated');
      flush();

      expect(screen.getByTestId('image')).toHaveClass('updated');
      expect(onLoadingStatusChange).not.toHaveBeenCalled();
    });

    it.skipIf(!isJSDOM)('hides the image from assistive technology until it loads', async () => {
      render(() => (
        <Avatar.Root>
          <Avatar.Image alt="Jane Doe" data-testid="image" keepMounted src="avatar.png" />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      // Only the fallback names the avatar while both are in the DOM.
      expect(screen.getByTestId('image')).toHaveAttribute('aria-hidden', 'true');
      expect(screen.queryByRole('img')).toBe(null);

      fireEvent.load(screen.getByTestId('image'));

      await waitFor(() => {
        expect(screen.getByTestId('image')).not.toHaveAttribute('aria-hidden');
      });
      expect(screen.getByRole('img', { name: 'Jane Doe' })).not.toBe(null);
    });

    it.skipIf(!isJSDOM)(
      'keeps the image hidden from assistive technology after an error',
      async () => {
        render(() => (
          <Avatar.Root>
            <Avatar.Image alt="Jane Doe" data-testid="image" keepMounted src="avatar.png" />
            <Avatar.Fallback>JD</Avatar.Fallback>
          </Avatar.Root>
        ));

        fireEvent.error(screen.getByTestId('image'));

        await waitFor(() => {
          expect(screen.getByTestId('image')).toHaveAttribute('data-error');
        });
        expect(screen.getByTestId('image')).toHaveAttribute('aria-hidden', 'true');
        expect(screen.getByText('JD')).not.toBe(null);
      },
    );

    it.skipIf(!isJSDOM)(
      'hides the image from assistive technology again when the source changes',
      async () => {
        const [src, setSrc] = createSignal('avatar-1.png');

        render(() => (
          <Avatar.Root>
            <Avatar.Image alt="Jane Doe" data-testid="image" keepMounted src={src()} />
            <Avatar.Fallback>JD</Avatar.Fallback>
          </Avatar.Root>
        ));

        fireEvent.load(screen.getByTestId('image'));

        await waitFor(() => {
          expect(screen.getByTestId('image')).not.toHaveAttribute('aria-hidden');
        });

        setSrc('avatar-2.png');
        flush();

        await waitFor(() => {
          expect(screen.getByTestId('image')).toHaveAttribute('aria-hidden', 'true');
        });
      },
    );

    it.skipIf(!isJSDOM)('preserves an explicitly provided aria-hidden value', async () => {
      render(() => (
        <Avatar.Root>
          <Avatar.Image
            alt="Jane Doe"
            aria-hidden="false"
            data-testid="image"
            keepMounted
            src="avatar.png"
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      expect(screen.getByTestId('image')).toHaveAttribute('aria-hidden', 'false');

      fireEvent.load(screen.getByTestId('image'));

      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });
      expect(screen.getByTestId('image')).toHaveAttribute('aria-hidden', 'false');
    });

    it.skipIf(!isJSDOM)('marks the not-loaded states with data attributes', async () => {
      render(() => (
        <Avatar.Root>
          <Avatar.Image data-testid="image" keepMounted src="avatar.png" />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      expect(screen.getByTestId('image')).toHaveAttribute('data-loading');

      fireEvent.load(screen.getByTestId('image'));

      await waitFor(() => {
        expect(screen.getByTestId('image')).not.toHaveAttribute('data-loading');
      });
      expect(screen.getByTestId('image')).not.toHaveAttribute('data-error');

      fireEvent.error(screen.getByTestId('image'));

      await waitFor(() => {
        expect(screen.getByTestId('image')).toHaveAttribute('data-error');
      });
    });

    it.skipIf(!isJSDOM)('does not override source props in a render callback', () => {
      render(() => (
        <Avatar.Root>
          <Avatar.Image
            keepMounted
            render={(props) => (
              <img
                alt=""
                data-testid="image"
                sizes="48px"
                src="avatar.png"
                srcset="avatar.png 1x"
                {...props}
              />
            )}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      const image = screen.getByTestId('image');
      expect(image).toHaveAttribute('sizes', '48px');
      expect(image).toHaveAttribute('src', 'avatar.png');
      expect(image).toHaveAttribute('srcset', 'avatar.png 1x');
    });

    it.skipIf(!isJSDOM)('applies the source props after the ones configuring the request', () => {
      let keys: string[] = [];

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            keepMounted
            src="avatar.png"
            loading="lazy"
            sizes="48px"
            srcset="avatar.png 1x, avatar@2x.png 2x"
            render={(props) => {
              keys = Object.keys(props);
              return <img alt="" {...props} />;
            }}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      // Safari and Firefox start fetching as soon as `src` lands. Anything configuring that
      // request has to be applied before it.
      expect(keys.indexOf('src')).toBeGreaterThan(keys.indexOf('loading'));
      expect(keys.indexOf('src')).toBeGreaterThan(keys.indexOf('sizes'));
      expect(keys.indexOf('src')).toBeGreaterThan(keys.indexOf('srcset'));
    });

    it.skipIf(isJSDOM)(
      'keeps the status reported by an element that does not forward a ref',
      async () => {
        restoreImage();
        restoreImage = () => {};
        const onLoadingStatusChange = vi.fn();
        const [className, setClassName] = createSignal('initial');

        function detachedRefImage(props: Record<string, unknown>) {
          // The ref is deliberately dropped: some image wrappers keep it for themselves.
          const rest = omit(props, 'ref');
          return <img alt="" {...rest} />;
        }

        render(() => (
          <Avatar.Root>
            <Avatar.Image
              keepMounted
              onLoadingStatusChange={onLoadingStatusChange}
              render={(props) =>
                detachedRefImage({
                  ...props,
                  get class() {
                    return className();
                  },
                  'data-testid': 'image',
                  src: TRANSPARENT_IMAGE_DATA_URI,
                })
              }
            />
            <Avatar.Fallback>JD</Avatar.Fallback>
          </Avatar.Root>
        ));

        await waitFor(() => {
          expect(screen.queryByText('JD')).toBe(null);
        });

        // Without an element to read, the effect must not overwrite the status the `load` event
        // already reported, or the fallback reappears over a loaded image.
        setClassName('updated');
        flush();

        expect(screen.queryByText('JD')).toBe(null);
        // No element to read means no `loading` is reported, but nothing overwrites `loaded`.
        expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual(['loaded']);
      },
    );

    it.skipIf(isJSDOM)('resets the status when the source changes to an unloaded one', async () => {
      restoreImage();
      restoreImage = () => {};
      // Solid: upstream's 'renders the image in the server HTML…' case (dropped here: React SSR)
      // preloads this source earlier in the file, so it is cached by now; preload it the same way.
      await new Promise<void>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to preload test image'));
        img.src = TRANSPARENT_IMAGE_DATA_URI;
      });
      const onLoadingStatusChange = vi.fn();
      const [src, setSrc] = createSignal(TRANSPARENT_IMAGE_DATA_URI);

      render(() => (
        <Avatar.Root>
          <Avatar.Image
            data-testid="image"
            keepMounted
            src={src()}
            onLoadingStatusChange={onLoadingStatusChange}
          />
          <Avatar.Fallback>JD</Avatar.Fallback>
        </Avatar.Root>
      ));

      // Solid: upstream's `await render` yields to the event loop, so the element's own `load`
      // event for the first source has fired before the swap; ours returns synchronously.
      await wait(0);

      await waitFor(() => {
        expect(screen.queryByText('JD')).toBe(null);
      });

      // The browser reports `complete === false` synchronously after the source changes, which
      // is what the reset relies on.
      setSrc('/missing-avatar.png');
      flush();

      expect(screen.getByTestId('image')).toHaveAttribute('data-loading');

      await waitFor(() => {
        expect(screen.getByTestId('image')).toHaveAttribute('data-error');
      });
      // The cached first source resolves in the initial layout effect, so it never reports
      // `loading`; the swap to an unloaded source does.
      expect(onLoadingStatusChange.mock.calls.map(([status]) => status)).toEqual([
        'loaded',
        'loading',
        'error',
      ]);
    });
  });

  describe.skipIf(isJSDOM)('animations', () => {
    afterEach(() => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
    });

    it('triggers enter animation via data-starting-style when mounting', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      let transitionFinished = false;
      const getAnimations = vi.fn((): Animation[] => []);

      function notifyTransitionFinished() {
        transitionFinished = true;
      }

      function handleImageRef(element: HTMLImageElement | null) {
        if (element) {
          element.getAnimations = getAnimations;
        }
      }

      const style = `
        .animation-test-image {
          transition: opacity 1ms;
        }

        .animation-test-image[data-starting-style],
        .animation-test-image[data-ending-style] {
          opacity: 0;
        }
      `;

      function Test() {
        const [showImage, setShowImage] = createSignal(false);

        function handleShowImage() {
          setShowImage(true);
        }

        return (
          <div>
            <style innerHTML={style} />
            <button onClick={handleShowImage}>Show image</button>
            <Avatar.Root>
              <Avatar.Image
                class="animation-test-image"
                data-testid="image"
                onTransitionEnd={notifyTransitionFinished}
                ref={handleImageRef}
                src={showImage() ? 'avatar.png' : undefined}
              />
            </Avatar.Root>
          </div>
        );
      }

      render(() => <Test />);
      expect(screen.queryByTestId('image')).toBe(null);

      fireEvent.click(screen.getByText('Show image'));

      await waitFor(() => {
        expect(transitionFinished).toBe(true);
      });

      expect(screen.getByTestId('image')).not.toBe(null);
      expect(getAnimations).not.toHaveBeenCalled();
    });

    it('applies data-ending-style before unmount', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const style = `
        @keyframes test-anim {
          to {
            opacity: 0;
          }
        }

        .animation-test-image[data-ending-style] {
          animation: test-anim 1ms;
        }
      `;

      function Test() {
        const [showImage, setShowImage] = createSignal(true);

        function handleHideImage() {
          setShowImage(false);
        }

        return (
          <div>
            <style innerHTML={style} />
            <button onClick={handleHideImage}>Hide image</button>
            <Avatar.Root>
              <Avatar.Image
                class="animation-test-image"
                data-testid="image"
                src={showImage() ? 'avatar.png' : undefined}
              />
            </Avatar.Root>
          </div>
        );
      }

      render(() => <Test />);
      expect(screen.getByTestId('image')).not.toBe(null);

      // `user.click` can yield a frame, which is long enough for the 1ms animation to finish.
      fireEvent.click(screen.getByText('Hide image'));

      expect(screen.getByTestId('image')).toHaveAttribute('data-ending-style');

      await waitFor(() => {
        expect(screen.queryByTestId('image')).toBe(null);
      });
    });

    it('does not apply the not-loaded state attributes without keepMounted', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;

      const style = `
        @keyframes test-anim {
          to {
            opacity: 0;
          }
        }

        .animation-test-image[data-ending-style] {
          animation: test-anim 200ms;
        }
      `;

      function Test() {
        const [showImage, setShowImage] = createSignal(true);

        function handleHideImage() {
          setShowImage(false);
        }

        return (
          <div>
            <style innerHTML={style} />
            <button onClick={handleHideImage}>Hide image</button>
            <Avatar.Root>
              <Avatar.Image
                class="animation-test-image"
                data-testid="image"
                src={showImage() ? 'avatar.png' : undefined}
              />
            </Avatar.Root>
          </div>
        );
      }

      render(() => <Test />);

      fireEvent.click(screen.getByText('Hide image'));

      await waitFor(() => {
        expect(screen.getByTestId('image')).toHaveAttribute('data-ending-style');
      });

      // The status attributes belong to `keepMounted`. In the default mode the element only
      // exists once the image loaded, so it must not pick them up while it animates out.
      expect(screen.getByTestId('image')).not.toHaveAttribute('data-error');
      expect(screen.getByTestId('image')).not.toHaveAttribute('data-loading');
    });

    it('does not apply data-ending-style with keepMounted', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      restoreImage();
      restoreImage = () => {};

      const style = `
        @keyframes test-anim {
          to {
            opacity: 0;
          }
        }

        .animation-test-image[data-ending-style] {
          animation: test-anim 1ms;
        }
      `;

      const [src, setSrc] = createSignal(TRANSPARENT_IMAGE_DATA_URI);

      function Test() {
        return (
          <div>
            <style innerHTML={style} />
            <Avatar.Root>
              <Avatar.Image
                class="animation-test-image"
                data-testid="image"
                keepMounted
                src={src()}
              />
            </Avatar.Root>
          </div>
        );
      }

      render(() => <Test />);

      await waitFor(() => {
        expect(screen.getByTestId('image')).not.toHaveAttribute('data-loading');
      });

      // The element never unmounts, so an exit animation would run and then reverse itself.
      // `data-loading` carries the state instead.
      setSrc('/missing-avatar.png');
      flush();

      expect(screen.getByTestId('image')).not.toHaveAttribute('data-ending-style');
      expect(screen.getByTestId('image')).toHaveAttribute('data-loading');
    });

    it('does not replay the enter animation for a cached image on hydration', async () => {
      globalThis.BASE_UI_ANIMATIONS_DISABLED = false;
      restoreImage();
      restoreImage = () => {};

      await new Promise<void>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to preload test image'));
        img.src = TRANSPARENT_IMAGE_DATA_URI;
      });

      const { hydrate } = await renderToString(KeepMountedAvatar, {
        src: TRANSPARENT_IMAGE_DATA_URI,
        alt: '',
      });

      await waitFor(() => {
        expect((screen.getByTestId('image') as HTMLImageElement).complete).toBe(true);
      });

      hydrate();

      // The browser painted the image before hydration, so animating it in would flash.
      expect(screen.getByTestId('image')).not.toHaveAttribute('data-starting-style');
    });
  });

  describe.skipIf(isJSDOM)('cached images', () => {
    // 1x1 transparent PNG
    const DATA_URI =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    it('does not flash fallback for a cached image during SSR hydration', async () => {
      // Restore real Image so this test exercises actual browser caching
      restoreImage();

      // Pre-load so the browser cache has the decoded image
      await new Promise<void>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to preload test image'));
        img.src = DATA_URI;
      });

      // Server render: no status is resolved on the server, so the fallback is in the HTML
      const { hydrate } = await renderToString(DefaultAvatar, { src: DATA_URI, alt: 'Jane Doe' });

      expect(screen.getByText('JD')).toBeVisible();
      expect(screen.queryByRole('img')).toBe(null);

      // For cached images, image.complete is true so the status resolves to 'loaded'
      // as hydration settles: no fallback flash.
      //
      // Assert synchronously (no waitFor) to verify the image is available on
      // the first post-hydration render, not after a delayed onload callback.
      hydrate();

      expect(screen.getByRole('img')).toHaveAttribute('src', DATA_URI);
      expect(screen.queryByText('JD')).toBe(null);
    });
  });

  it.skipIf(!isJSDOM)('shows the image immediately for a cached src', () => {
    render(() => (
      <Avatar.Root>
        <Avatar.Image src="https://example.com/cached-avatar.png" alt="Jane Doe" />
        <Avatar.Fallback>JD</Avatar.Fallback>
      </Avatar.Root>
    ));

    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/cached-avatar.png');
    expect(screen.queryByText('JD')).toBe(null);
  });
});
