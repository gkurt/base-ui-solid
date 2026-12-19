// Port of packages/react/src/slider/thumb/SliderThumb.test.tsx
// Dropped:
// - React-only: the server-side rendering and hydration cases (`renderToString`, the
//   pre-hydration script, the en-US-until-hydrated `aria-valuetext` case).
// - Layout-only (`skipIf(isJSDOM)` upstream, they need real layout or a real `ResizeObserver`):
//   'places the hidden input exactly over the thumb', 'recomputes (range) inset positions when the
//   slider becomes visible', 'recomputes inset positions when the control resizes', the
//   `moves the indicator end ...` case 'with a resize', 'disconnects its ResizeObserver when the
//   slider unmounts during the mount measurement' and 'updates inset positions before the next
//   paint'.
// Adapted:
// - The other `skipIf(isJSDOM)` cases run in jsdom: focus moves through user-event, inset
//   positions come from stubbed rects (a 200px control, 40px thumbs), and the 'positioning styles'
//   cases read the thumb's `inset-inline-start` percentage instead of the computed `left` (jsdom
//   has no layout); `createTouches` gets a minimal `Touch` stand-in.
// - `render={<X />}` becomes a render function; `tabIndex` is `tabindex`; `setProps` and
//   `useState` become signals. The React "unstable merged ref" case renders through a function.
import { expect, vi, describe, it, beforeAll, afterAll, afterEach } from 'vitest';
import { createSignal, For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Slider } from '..';
import { Field } from '../../field';
import { createTouches, getHorizontalSliderRect } from '../utils/test-utils';
import { describeConformance } from '../../../test/describeConformance';

const globalWithTouch = globalThis as { Touch?: unknown };
const hadTouch = typeof globalWithTouch.Touch !== 'undefined';

beforeAll(() => {
  if (!hadTouch) {
    globalWithTouch.Touch = class Touch {
      constructor(init: object) {
        Object.assign(this, init);
      }
    };
  }
});

afterAll(() => {
  if (!hadTouch) {
    delete globalWithTouch.Touch;
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(ui: () => JSX.Element) {
  const user = userEvent.setup();
  const result = render(ui);
  return {
    ...result,
    user: {
      async click(element: Element) {
        await user.click(element);
        flush();
      },
      async keyboard(text: string) {
        await user.keyboard(text);
        flush();
      },
    },
  };
}

function focus(element: HTMLElement) {
  element.focus();
  flush();
}

describe('<Slider.Thumb />', () => {
  describeConformance((props) => <Slider.Thumb {...props} />, () => ({
    render: (node) => {
      return render(() => <Slider.Root>{node()}</Slider.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  it('adds data-disabled when only the thumb is disabled', () => {
    render(() => (
      <Slider.Root defaultValue={50}>
        <Slider.Control>
          <Slider.Thumb disabled data-testid="thumb" />
        </Slider.Control>
      </Slider.Root>
    ));

    expect(screen.getByTestId('thumb')).toHaveAttribute('data-disabled');
  });

  it('sets the thumb index data attribute', () => {
    render(() => (
      <Slider.Root defaultValue={50}>
        <Slider.Control>
          <Slider.Thumb data-testid="thumb" />
        </Slider.Control>
      </Slider.Root>
    ));

    expect(screen.getByTestId('thumb')).toHaveAttribute('data-index', '0');
  });

  it('settles when the rendered component merges its own ref', () => {
    render(() => (
      <Slider.Root defaultValue={50}>
        <Slider.Control>
          <Slider.Thumb
            render={(props) => {
              let internal: HTMLDivElement | undefined;
              const ref = (element: HTMLDivElement) => {
                internal = element;
                (props.ref as ((element: HTMLDivElement) => void) | undefined)?.(element);
              };
              void internal;
              return <div {...props} ref={ref} />;
            }}
          />
        </Slider.Control>
      </Slider.Root>
    ));

    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  describe('ARIA attributes', () => {
    it.each([
      { attr: 'aria-label' },
      { attr: 'aria-labelledby' },
      { attr: 'aria-describedby' },
      { attr: 'aria-valuetext' },
    ])('forwards $attr to the input', ({ attr }) => {
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb
              {...{
                [attr]: 'test',
              }}
            />
          </Slider.Control>
        </Slider.Root>
      ));
      expect(screen.getByRole('slider')).toHaveAttribute(attr, 'test');
    });

    it('prefers getAriaValueText over a direct aria-valuetext prop', () => {
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb
              aria-valuetext="ignored"
              getAriaValueText={(formatted) => `${formatted} percent`}
            />
          </Slider.Control>
        </Slider.Root>
      ));
      expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '50 percent');
    });
  });

  describe('prop: onKeyDown', () => {
    it('forwards key events that the slider does not handle', () => {
      const handleKeyDown = vi.fn();
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb onKeyDown={handleKeyDown} />
          </Slider.Control>
        </Slider.Root>
      ));

      const slider = screen.getByRole('slider');
      focus(slider);
      fireEvent.keyDown(slider, { key: 'Enter' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
    });

    it.each([{ key: 'ArrowRight' }, { key: 'PageUp' }])(
      'forwards handled $key key events',
      ({ key }) => {
        const handleKeyDown = vi.fn();
        render(() => (
          <Slider.Root defaultValue={50}>
            <Slider.Control>
              <Slider.Thumb onKeyDown={handleKeyDown} />
            </Slider.Control>
          </Slider.Root>
        ));

        const slider = screen.getByRole('slider');
        focus(slider);
        fireEvent.keyDown(slider, { key });

        expect(handleKeyDown).toHaveBeenCalledTimes(1);
      },
    );

    it('allows preventing the internal key handling', () => {
      const handleKeyDown = vi.fn((event: KeyboardEvent) => {
        event.preventDefault();
      });

      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb onKeyDown={handleKeyDown} />
          </Slider.Control>
        </Slider.Root>
      ));

      const slider = screen.getByRole('slider');
      focus(slider);
      fireEvent.keyDown(slider, { key: 'ArrowRight' });

      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(slider).toHaveAttribute('aria-valuenow', '50');
    });

    it('does not commit NaN when more thumbs are rendered than values', () => {
      const onValueChange = vi.fn();
      const onValueCommitted = vi.fn();

      render(() => (
        <Slider.Root
          defaultValue={[10, 20]}
          onValueChange={onValueChange}
          onValueCommitted={onValueCommitted}
        >
          <Slider.Control>
            <Slider.Thumb />
            <Slider.Thumb />
            <Slider.Thumb />
          </Slider.Control>
        </Slider.Root>
      ));

      const extraThumb = screen.getAllByRole('slider')[2];
      focus(extraThumb);
      fireEvent.keyDown(extraThumb, { key: 'ArrowRight' });

      expect(onValueChange).not.toHaveBeenCalled();
      expect(onValueCommitted).not.toHaveBeenCalled();
    });
  });

  // AT (e.g. Android Talkback) may use increase/decrease actions to interact
  // with the slider which works on `input type="range"` via change events, but
  // not pure ARIA implementations using `div role="slider"`. The `input`
  // element(s) must be the only focusable element(s).
  // See:
  // - https://issues.chromium.org/issues/40816094
  // - https://github.com/mui/material-ui/issues/23506
  describe('events', () => {
    describe('focus and blur', () => {
      it('single thumb', async () => {
        const focusAndBlurSpy = vi.fn((event) => event.target);
        const { user } = setup(() => (
          <Slider.Root defaultValue={50}>
            <Slider.Control>
              <Slider.Thumb onFocus={focusAndBlurSpy} onBlur={focusAndBlurSpy} />
            </Slider.Control>
          </Slider.Root>
        ));
        expect(document.body).toHaveFocus();
        const input = screen.getByRole('slider');
        expect(input.tagName).toBe('INPUT');
        expect(input).toHaveAttribute('type', 'range');

        await user.keyboard('[Tab]');
        // We assert above that the tabbable elements of the slider are
        // input[type="range"] because TalkBack doesn't simulate keyboard events for increments
        // or decrements (proof: https://issues.chromium.org/issues/40816094). Instead, it triggers change events on those native slider inputs.
        expect(input).toHaveFocus();
        expect(focusAndBlurSpy.mock.calls.length).toBe(1);
        expect(focusAndBlurSpy.mock.results[0]?.value).toBe(input);

        await user.keyboard('[Tab]');
        expect(document.body).toHaveFocus();
        expect(focusAndBlurSpy.mock.calls.length).toBe(2);
        expect(focusAndBlurSpy.mock.results.at(-1)?.value).toBe(input);
      });

      it('multiple thumbs', async () => {
        const focusSpy = vi.fn((event) => event.target);
        const blurSpy = vi.fn((event) => event.target);
        const { user } = setup(() => (
          <Slider.Root defaultValue={[50, 70]}>
            <Slider.Control>
              <Slider.Thumb onFocus={focusSpy} onBlur={blurSpy} />
              <Slider.Thumb onFocus={focusSpy} onBlur={blurSpy} />
            </Slider.Control>
          </Slider.Root>
        ));
        expect(document.body).toHaveFocus();
        const [slider1, slider2] = screen.getAllByRole('slider');
        expect(slider1).toHaveProperty('tagName', 'INPUT');
        expect(slider1).toHaveAttribute('type', 'range');
        expect(slider2).toHaveProperty('tagName', 'INPUT');
        expect(slider2).toHaveAttribute('type', 'range');

        await user.keyboard('[Tab]');
        expect(slider1).toHaveFocus();
        expect(focusSpy.mock.calls.length).toBe(1);
        expect(focusSpy.mock.results.at(-1)?.value).toBe(slider1);

        await user.keyboard('[Tab]');
        expect(blurSpy.mock.calls.length).toBe(1);
        expect(blurSpy.mock.results.at(-1)?.value).toBe(slider1);
        expect(slider2).toHaveFocus();
        expect(focusSpy.mock.calls.length).toBe(2);
        expect(focusSpy.mock.results.at(-1)?.value).toBe(slider2);

        await user.keyboard('[Tab]');
        expect(blurSpy.mock.calls.length).toBe(2);
        expect(blurSpy.mock.results.at(-1)?.value).toBe(slider2);
        expect(document.body).toHaveFocus();
      });

      it('does not emit extra blur and focus events when restoring focus-visible', async () => {
        const focusSpy = vi.fn((event) => event.target);
        const blurSpy = vi.fn((event) => event.target);

        render(() => (
          <Slider.Root defaultValue={40}>
            <Slider.Control data-testid="control">
              <Slider.Thumb onFocus={focusSpy} onBlur={blurSpy} />
            </Slider.Control>
          </Slider.Root>
        ));

        const sliderControl = screen.getByTestId('control');
        vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(
          getHorizontalSliderRect,
        );

        const slider = screen.getByRole('slider');

        fireEvent.pointerDown(sliderControl, {
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientX: 40,
          clientY: 0,
        });

        await waitFor(() => {
          expect(slider).toHaveFocus();
        });
        expect(focusSpy).toHaveBeenCalledTimes(1);
        expect(focusSpy.mock.results[0]?.value).toBe(slider);
        expect(blurSpy).not.toHaveBeenCalled();

        fireEvent.keyDown(slider, { key: 'ArrowRight' });

        expect(focusSpy).toHaveBeenCalledTimes(1);
        expect(blurSpy).not.toHaveBeenCalled();
      });

      it('forwards focus and blur to the input so `currentTarget` is the input', async () => {
        const focusSpy = vi.fn();
        const blurSpy = vi.fn();
        const { user } = setup(() => (
          <Slider.Root defaultValue={50}>
            <Slider.Control>
              <Slider.Thumb
                onFocus={(event) => focusSpy(event.currentTarget)}
                onBlur={(event) => blurSpy(event.currentTarget)}
              />
            </Slider.Control>
          </Slider.Root>
        ));

        await user.keyboard('[Tab]');
        expect(focusSpy).toHaveBeenCalledTimes(1);
        expect(focusSpy.mock.calls[0][0]).toHaveProperty('tagName', 'INPUT');

        await user.keyboard('[Tab]');
        expect(blurSpy).toHaveBeenCalledTimes(1);
        expect(blurSpy.mock.calls[0][0]).toHaveProperty('tagName', 'INPUT');
      });

      it('does not commit field validation when moving focus between range thumbs', async () => {
        const validateSpy = vi.fn(() => null);
        const { user } = setup(() => (
          <Field.Root validationMode="onBlur" validate={validateSpy}>
            <Slider.Root defaultValue={[20, 50]}>
              <Slider.Control>
                <Slider.Thumb index={0} />
                <Slider.Thumb index={1} />
              </Slider.Control>
            </Slider.Root>
          </Field.Root>
        ));

        const [thumb0, thumb1] = screen.getAllByRole('slider');

        await user.keyboard('[Tab]');
        expect(thumb0).toHaveFocus();

        validateSpy.mockClear();

        await user.keyboard('[Tab]');
        expect(thumb1).toHaveFocus();
        expect(validateSpy).not.toHaveBeenCalled();

        await user.keyboard('[Tab]');
        expect(thumb1).not.toHaveFocus();
        await waitFor(() => {
          expect(validateSpy).toHaveBeenCalledTimes(1);
        });
      });

      it('commits field validation when focus moves from a thumb to an arbitrary Control child', async () => {
        const validateSpy = vi.fn(() => null);
        const { user } = setup(() => (
          <>
            <Field.Root validationMode="onBlur" validate={validateSpy} data-testid="field">
              <Slider.Root defaultValue={[20, 50]}>
                <Slider.Control>
                  <Slider.Thumb index={0} />
                  <Slider.Thumb index={1} />
                  <button type="button">Help</button>
                </Slider.Control>
              </Slider.Root>
            </Field.Root>
            <button type="button">Outside</button>
          </>
        ));

        const [thumb0, thumb1] = screen.getAllByRole('slider');

        await user.keyboard('[Tab]');
        expect(thumb0).toHaveFocus();
        validateSpy.mockClear();

        await user.keyboard('[Tab]');
        expect(thumb1).toHaveFocus();
        expect(validateSpy).not.toHaveBeenCalled();

        await user.keyboard('[Tab]');
        expect(screen.getByRole('button', { name: 'Help' })).toHaveFocus();
        await waitFor(() => {
          expect(validateSpy).toHaveBeenCalledTimes(1);
        });
        flush();
        expect(screen.getByTestId('field')).toHaveAttribute('data-touched');
        expect(screen.getByTestId('field')).not.toHaveAttribute('data-focused');

        await user.keyboard('[Tab]');
        expect(screen.getByRole('button', { name: 'Outside' })).toHaveFocus();
        expect(validateSpy).toHaveBeenCalledTimes(1);
      });
    });

    describe('change', () => {
      it('handles change events', () => {
        const handleValueChange = vi.fn();
        render(() => (
          <Slider.Root defaultValue={50} onValueChange={handleValueChange}>
            <Slider.Control>
              <Slider.Thumb />
            </Slider.Control>
          </Slider.Root>
        ));

        const slider = screen.getByRole('slider');
        expect(slider).toHaveAttribute('aria-valuenow', '50');
        fireEvent.change(slider, { target: { value: '51' } });
        expect(handleValueChange.mock.calls.length).toBe(1);
        expect(slider).toHaveAttribute('aria-valuenow', '51');
      });

      it('does not change the value beyond min and max', () => {
        const handleValueChange = vi.fn();
        render(() => (
          <Slider.Root defaultValue={50} min={40} max={60} onValueChange={handleValueChange}>
            <Slider.Control>
              <Slider.Thumb />
            </Slider.Control>
          </Slider.Root>
        ));

        const slider = screen.getByRole('slider');
        expect(slider).toHaveAttribute('aria-valuenow', '50');

        fireEvent.change(slider, { target: { value: '30' } });
        expect(slider).toHaveAttribute('aria-valuenow', '40');
        expect(handleValueChange.mock.calls.length).toBe(1);
        fireEvent.change(slider, { target: { value: '30' } });
        expect(handleValueChange.mock.calls.length).toBe(1);

        fireEvent.change(slider, { target: { value: '70' } });
        expect(slider).toHaveAttribute('aria-valuenow', '60');
        expect(handleValueChange.mock.calls.length).toBe(2);
        fireEvent.change(slider, { target: { value: '70' } });
        expect(handleValueChange.mock.calls.length).toBe(2);
      });

      it('handles non-integer values', () => {
        const handleValueChange = vi.fn();
        render(() => (
          <Slider.Root
            defaultValue={50}
            min={-100}
            max={100}
            step={0.00000001}
            onValueChange={handleValueChange}
          >
            <Slider.Control>
              <Slider.Thumb />
            </Slider.Control>
          </Slider.Root>
        ));

        const slider = screen.getByRole('slider');
        expect(slider).toHaveAttribute('aria-valuenow', '50');
        expect(slider).toHaveAttribute('step', '1e-8');

        fireEvent.change(slider, { target: { value: '51.1' } });
        expect(slider).toHaveAttribute('aria-valuenow', '51.1');

        fireEvent.change(slider, { target: { value: '0.00000005' } });
        expect(slider).toHaveAttribute('aria-valuenow', '5e-8');

        fireEvent.change(slider, { target: { value: '1e-7' } });
        expect(slider).toHaveAttribute('aria-valuenow', '1e-7');
      });
    });
  });

  describe('prop: tabindex', () => {
    it('does not apply tabindex to the thumb element by default', () => {
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb data-testid="thumb" />
          </Slider.Control>
        </Slider.Root>
      ));

      expect(screen.getByTestId('thumb')).not.toHaveAttribute('tabindex');
      expect(screen.getByRole('slider')).toHaveProperty('tabIndex', 0);
    });

    it('can be removed from the tab sequence', async () => {
      const { user } = setup(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb tabindex={-1} />
          </Slider.Control>
        </Slider.Root>
      ));

      expect(screen.getByRole('slider')).toHaveProperty('tabIndex', -1);
      expect(document.body).toHaveFocus();
      await user.keyboard('[Tab]');
      expect(document.body).toHaveFocus();
    });
  });

  describe('prop: children', () => {
    it('renders the nested input as a sibling to children', () => {
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb data-testid="thumb">
              <span data-testid="child" />
            </Slider.Thumb>
          </Slider.Control>
        </Slider.Root>
      ));

      const thumb = screen.getByTestId('thumb');
      expect(thumb.querySelector('input[type="range"]')).toBe(screen.getByRole('slider'));
      expect(thumb.querySelector('[data-testid="child"]')).toBe(screen.getByTestId('child'));
    });

    it('renders the nested input when using the tag render prop', () => {
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb render="span" data-testid="thumb">
              <span data-testid="child" />
            </Slider.Thumb>
          </Slider.Control>
        </Slider.Root>
      ));

      const thumb = screen.getByTestId('thumb');
      expect(thumb.tagName).toBe('SPAN');
      expect(thumb.querySelector('input[type="range"]')).toBe(screen.getByRole('slider'));
      expect(thumb.querySelector('[data-testid="child"]')).toBe(screen.getByTestId('child'));
    });

    it('renders the nested input when using the function render prop', () => {
      render(() => (
        <Slider.Root defaultValue={50}>
          <Slider.Control>
            <Slider.Thumb render={(props) => <div data-testid="thumb" {...props} />}>
              <span data-testid="child" />
            </Slider.Thumb>
          </Slider.Control>
        </Slider.Root>
      ));

      const thumb = screen.getByTestId('thumb');
      expect(thumb.querySelector('input[type="range"]')).toBe(screen.getByRole('slider'));
      expect(thumb.querySelector('[data-testid="child"]')).toBe(screen.getByTestId('child'));
    });
  });

  describe('prop: inputRef', () => {
    it('can focus the input element', async () => {
      function App() {
        const inputRef = { current: null as HTMLInputElement | null };
        return (
          <>
            <Slider.Root defaultValue={50}>
              <Slider.Control>
                <Slider.Thumb inputRef={inputRef} />
              </Slider.Control>
            </Slider.Root>
            <button
              onClick={() => {
                if (inputRef.current) {
                  inputRef.current.focus();
                }
              }}
            >
              Button
            </button>
          </>
        );
      }
      const { user } = setup(() => <App />);

      expect(document.body).toHaveFocus();
      await user.click(screen.getByText('Button'));
      expect(screen.getByRole('slider')).toHaveFocus();
    });
  });

  it('preserves the grab offset when dragging a vertical thumb', () => {
    const onValueChange = vi.fn();

    render(() => (
      <Slider.Root defaultValue={50} orientation="vertical" onValueChange={onValueChange}>
        <Slider.Control data-testid="control">
          <Slider.Thumb data-testid="thumb" />
        </Slider.Control>
      </Slider.Root>
    ));

    const control = screen.getByTestId('control');
    const thumb = screen.getByTestId('thumb');
    vi.spyOn(control, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 10, 100));
    vi.spyOn(thumb, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 10, 20));

    fireEvent.pointerDown(thumb, { button: 0, buttons: 1, clientX: 5, clientY: 60 });
    fireEvent.pointerMove(document.body, { buttons: 1, clientX: 5, clientY: 80 });

    expect(onValueChange).toHaveBeenLastCalledWith(
      30,
      expect.objectContaining({ activeThumbIndex: 0, reason: 'drag' }),
    );
  });

  describe('stacking order', () => {
    it('relies on DOM order before any thumb is used', () => {
      render(() => (
        <Slider.Root defaultValue={[20, 20]}>
          <Slider.Control>
            <Slider.Thumb data-testid="thumb-0" />
            <Slider.Thumb data-testid="thumb-1" />
          </Slider.Control>
        </Slider.Root>
      ));

      expect(screen.getByTestId('thumb-0').style.zIndex).toBe('');
      expect(screen.getByTestId('thumb-1').style.zIndex).toBe('');
    });

    it('keeps the most recently active thumb on top after focus moves away', async () => {
      const { user } = setup(() => (
        <Slider.Root defaultValue={[20, 20]}>
          <Slider.Control>
            <Slider.Thumb data-testid="thumb-0" />
            <Slider.Thumb data-testid="thumb-1" />
          </Slider.Control>
        </Slider.Root>
      ));

      const [thumb0, thumb1] = [screen.getByTestId('thumb-0'), screen.getByTestId('thumb-1')];

      await user.keyboard('[Tab]');
      expect(screen.getAllByRole('slider')[0]).toHaveFocus();
      expect(thumb0.style.zIndex).toBe('2');

      await user.keyboard('[Tab]');
      expect(screen.getAllByRole('slider')[1]).toHaveFocus();
      expect(thumb1.style.zIndex).toBe('2');

      await user.keyboard('[Tab]');
      expect(document.body).toHaveFocus();
      expect(thumb1.style.zIndex).toBe('1');
      expect(thumb0.style.zIndex).toBe('');
    });
  });

  describe('prop: thumbAlignment', () => {
    // Solid: jsdom has no layout. A 200px control and 40px thumbs, as upstream styles them.
    function stubInsetLayout() {
      const original = Element.prototype.getBoundingClientRect;
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        if (this.getAttribute('data-testid') === 'control') {
          return new DOMRect(0, 0, 200, 10);
        }
        if (this.getAttribute('data-testid')?.startsWith('thumb')) {
          return new DOMRect(0, 0, 40, 10);
        }
        return original.call(this);
      });
    }

    // The thumb center, as a percentage of the control, for a value in [0, 100].
    function insetPercent(value: number) {
      return `${((20 + (160 * value) / 100) / 200) * 100}%`;
    }

    it('recomputes inset positions when the value changes', async () => {
      stubInsetLayout();
      render(() => (
        <Slider.Root defaultValue={0} thumbAlignment="edge" style={{ width: '200px' }}>
          <Slider.Control
            data-testid="control"
            style={{ position: 'relative', width: '100%', height: '10px' }}
          >
            <Slider.Track style={{ position: 'relative', width: '100%', height: '10px' }}>
              <Slider.Thumb data-testid="thumb" style={{ width: '40px', height: '10px' }} />
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      ));

      const thumb = screen.getByTestId('thumb');

      await waitFor(() => {
        flush();
        expect(thumb.style.getPropertyValue('--position')).toBe(insetPercent(0));
      });

      const slider = screen.getByRole('slider');
      focus(slider);
      fireEvent.keyDown(slider, { key: 'End' });

      expect(slider).toHaveAttribute('aria-valuenow', '100');
      await waitFor(() => {
        expect(thumb.style.getPropertyValue('--position')).toBe(insetPercent(100));
      });
    });

    it('hides the thumb when min and max become equal', async () => {
      stubInsetLayout();
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const [max, setMax] = createSignal(100);
      render(() => (
        <Slider.Root
          value={0}
          min={0}
          max={max()}
          thumbAlignment="edge"
          style={{ width: '200px' }}
        >
          <Slider.Control
            data-testid="control"
            style={{ position: 'relative', width: '100%', height: '10px' }}
          >
            <Slider.Track style={{ position: 'relative', width: '100%', height: '10px' }}>
              <Slider.Thumb data-testid="thumb" style={{ width: '40px', height: '10px' }} />
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      ));
      const thumb = screen.getByTestId('thumb');

      await waitFor(() => {
        flush();
        expect(thumb.style.visibility).toBe('');
      });

      setMax(0);
      flush();
      expect(warnSpy.mock.calls.some((args) => String(args[0]).includes('Slider `max` must be greater than `min`.'))).toBe(true);

      await waitFor(() => {
        expect(thumb.style.visibility).toBe('hidden');
      });
    });

    it('moves the indicator end to a thumb that becomes the last thumb', async () => {
      stubInsetLayout();
      const [value, setValue] = createSignal([20, 50, 80]);
      render(() => (
        <Slider.Root value={value()} thumbAlignment="edge" style={{ width: '200px' }}>
          <Slider.Control
            data-testid="control"
            style={{ position: 'relative', width: '100%', height: '10px' }}
          >
            <Slider.Track style={{ position: 'relative', width: '100%', height: '10px' }}>
              <Slider.Indicator data-testid="indicator" />
              <For each={value()}>
                {(_, index) => (
                  <Slider.Thumb
                    index={index()}
                    data-testid={`thumb-${index()}`}
                    style={{ width: '40px', height: '10px' }}
                  />
                )}
              </For>
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      ));

      const indicator = screen.getByTestId('indicator');
      const getIndicatorEnd = () =>
        parseFloat(indicator.style.getPropertyValue('--start-position')) +
        parseFloat(indicator.style.getPropertyValue('--relative-size'));

      await waitFor(() => {
        flush();
        expect(getIndicatorEnd()).toBeCloseTo(parseFloat(insetPercent(80)));
      });

      setValue([20, 50]);
      flush();

      expect(screen.queryByTestId('thumb-2')).toBe(null);
      await waitFor(() => {
        expect(getIndicatorEnd()).toBeCloseTo(parseFloat(insetPercent(50)));
      });
    });

    it('moves the indicator start to a thumb that becomes the first thumb', async () => {
      stubInsetLayout();
      const [value, setValue] = createSignal([20, 50, 80]);
      render(() => (
        <Slider.Root value={value()} thumbAlignment="edge" style={{ width: '200px' }}>
          <Slider.Control
            data-testid="control"
            style={{ position: 'relative', width: '100%', height: '10px' }}
          >
            <Slider.Track style={{ position: 'relative', width: '100%', height: '10px' }}>
              <Slider.Indicator data-testid="indicator" />
              <For each={value()}>
                {(thumbValue, index) => (
                  <Slider.Thumb
                    index={index()}
                    data-testid={`thumb-${thumbValue}`}
                    style={{ width: '40px', height: '10px' }}
                  />
                )}
              </For>
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
      ));

      const indicator = screen.getByTestId('indicator');
      const getIndicatorStart = () =>
        parseFloat(indicator.style.getPropertyValue('--start-position'));

      await waitFor(() => {
        flush();
        expect(getIndicatorStart()).toBeCloseTo(parseFloat(insetPercent(20)));
      });

      setValue([50, 80]);
      flush();

      expect(screen.queryByTestId('thumb-20')).toBe(null);
      await waitFor(() => {
        expect(getIndicatorStart()).toBeCloseTo(parseFloat(insetPercent(50)));
      });
    });
  });

  /**
   * Upstream: browser tests render with 1024px width by default, so most tests here set
   * the component to `width: 100px` to make the asserted values more readable.
   * Solid: jsdom has no layout, so the thumb's `inset-inline-start` percentage stands in for its
   * computed `left` (the same number at a 100px width).
   */
  describe('positioning styles', () => {
    function getThumbStart(thumb: HTMLElement) {
      return thumb.style.getPropertyValue('inset-inline-start');
    }

    describe('positions the thumb when dragged', () => {
      it('single thumb', () => {
        render(() => (
          <Slider.Root
            style={{
              width: '1000px',
            }}
          >
            <Slider.Control data-testid="control">
              <Slider.Track>
                <Slider.Indicator />
                <Slider.Thumb data-testid="thumb" />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
        ));

        const sliderControl = screen.getByTestId('control');
        const thumb = screen.getByTestId('thumb');

        vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(() =>
          getHorizontalSliderRect(1000),
        );

        fireEvent.touchStart(
          sliderControl,
          createTouches([{ identifier: 1, clientX: 20, clientY: 0 }]),
        );
        fireEvent.touchMove(
          document.body,
          createTouches([{ identifier: 1, clientX: 199, clientY: 0 }]),
        );
        fireEvent.touchMove(
          document.body,
          createTouches([{ identifier: 1, clientX: 199, clientY: 0 }]),
        );

        fireEvent.touchMove(
          document.body,
          createTouches([{ identifier: 1, clientX: 199, clientY: 0 }]),
        );

        expect(getThumbStart(thumb)).toBe('20%');
        fireEvent.touchEnd(
          document.body,
          createTouches([{ identifier: 1, clientX: 0, clientY: 0 }]),
        );
        expect(getThumbStart(thumb)).toBe('20%');
      });

      it('multiple thumbs', () => {
        render(() => (
          <Slider.Root
            defaultValue={[20, 40]}
            style={{
              width: '1000px',
            }}
          >
            <Slider.Control data-testid="control">
              <Slider.Track>
                <Slider.Indicator />
                <Slider.Thumb data-testid="thumb" />
                <Slider.Thumb data-testid="thumb" />
              </Slider.Track>
            </Slider.Control>
          </Slider.Root>
        ));

        const sliderControl = screen.getByTestId('control');
        const [thumb1, thumb2] = screen.getAllByTestId('thumb');

        vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(() =>
          getHorizontalSliderRect(1000),
        );
        // Solid: thumbs measured where upstream's layout puts them (20% and 40% of 1000px).
        vi.spyOn(thumb1, 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 0, 0, 10));
        vi.spyOn(thumb2, 'getBoundingClientRect').mockReturnValue(new DOMRect(400, 0, 0, 10));

        fireEvent.touchStart(
          sliderControl,
          createTouches([{ identifier: 1, clientX: 400, clientY: 0 }]),
        );
        fireEvent.touchMove(
          document.body,
          createTouches([{ identifier: 1, clientX: 699, clientY: 0 }]),
        );
        fireEvent.touchMove(
          document.body,
          createTouches([{ identifier: 1, clientX: 699, clientY: 0 }]),
        );

        fireEvent.touchMove(
          document.body,
          createTouches([{ identifier: 1, clientX: 699, clientY: 0 }]),
        );

        expect(getThumbStart(thumb2)).toBe('70%');
        fireEvent.touchEnd(
          document.body,
          createTouches([{ identifier: 1, clientX: 0, clientY: 0 }]),
        );
        expect(getThumbStart(thumb1)).toBe('20%');
        expect(getThumbStart(thumb2)).toBe('70%');
      });

      describe('prop: thumbCollisionBehavior', () => {
        function getSliderValues() {
          return screen
            .getAllByRole('slider')
            .map((input) => Number(input.getAttribute('aria-valuenow')));
        }

        function stubThumbs(values: number[]) {
          screen.getAllByTestId(/^thumb/).forEach((thumb, index) => {
            vi.spyOn(thumb, 'getBoundingClientRect').mockReturnValue(
              new DOMRect(values[index] * 10, 0, 0, 10),
            );
          });
        }

        it('prevents thumbs from passing each other when set to "none"', () => {
          render(() => (
            <Slider.Root
              defaultValue={[20, 40]}
              thumbCollisionBehavior="none"
              style={{
                width: '1000px',
              }}
            >
              <Slider.Control data-testid="control">
                <Slider.Track>
                  <Slider.Indicator />
                  <Slider.Thumb index={0} data-testid="thumb1" />
                  <Slider.Thumb index={1} data-testid="thumb2" />
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          ));

          const sliderControl = screen.getByTestId('control');

          vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(() =>
            getHorizontalSliderRect(1000),
          );
          stubThumbs([20, 40]);

          fireEvent.touchStart(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 200, clientY: 0 }]),
          );
          fireEvent.touchMove(
            document.body,
            createTouches([{ identifier: 1, clientX: 600, clientY: 0 }]),
          );
          fireEvent.touchEnd(
            document.body,
            createTouches([{ identifier: 1, clientX: 600, clientY: 0 }]),
          );

          expect(getSliderValues()).toEqual([40, 40]);
        });

        it('pushes adjacent thumbs forward when set to "push"', () => {
          render(() => (
            <Slider.Root
              defaultValue={[20, 40]}
              thumbCollisionBehavior="push"
              style={{
                width: '1000px',
              }}
            >
              <Slider.Control data-testid="control">
                <Slider.Track>
                  <Slider.Indicator />
                  <Slider.Thumb index={0} data-testid="thumb1" />
                  <Slider.Thumb index={1} data-testid="thumb2" />
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          ));

          const sliderControl = screen.getByTestId('control');

          vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(() =>
            getHorizontalSliderRect(1000),
          );
          stubThumbs([20, 40]);

          fireEvent.touchStart(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 200, clientY: 0 }]),
          );
          fireEvent.touchMove(
            document.body,
            createTouches([{ identifier: 1, clientX: 650, clientY: 0 }]),
          );
          fireEvent.touchEnd(
            document.body,
            createTouches([{ identifier: 1, clientX: 650, clientY: 0 }]),
          );

          expect(getSliderValues()).toEqual([65, 65]);
        });

        it('allows thumbs to swap when set to "swap"', () => {
          render(() => (
            <Slider.Root
              defaultValue={[20, 40]}
              thumbCollisionBehavior="swap"
              style={{
                width: '1000px',
              }}
            >
              <Slider.Control data-testid="control">
                <Slider.Track>
                  <Slider.Indicator />
                  <Slider.Thumb index={0} data-testid="thumb1" />
                  <Slider.Thumb index={1} data-testid="thumb2" />
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          ));

          const sliderControl = screen.getByTestId('control');

          vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(() =>
            getHorizontalSliderRect(1000),
          );
          stubThumbs([20, 40]);

          fireEvent.touchStart(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 200, clientY: 0 }]),
          );
          fireEvent.touchMove(
            document.body,
            createTouches([{ identifier: 1, clientX: 700, clientY: 0 }]),
          );
          fireEvent.touchEnd(
            document.body,
            createTouches([{ identifier: 1, clientX: 700, clientY: 0 }]),
          );

          expect(getSliderValues()).toEqual([40, 70]);
        });

        it('maintains minimum steps between values when swapping', () => {
          render(() => (
            <Slider.Root
              defaultValue={[20, 40, 60]}
              minStepsBetweenValues={10}
              thumbCollisionBehavior="swap"
              style={{
                width: '1000px',
              }}
            >
              <Slider.Control data-testid="control">
                <Slider.Track>
                  <Slider.Indicator />
                  <Slider.Thumb index={0} data-testid="thumb1" />
                  <Slider.Thumb index={1} data-testid="thumb2" />
                  <Slider.Thumb index={2} data-testid="thumb3" />
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          ));

          const sliderControl = screen.getByTestId('control');

          vi.spyOn(sliderControl, 'getBoundingClientRect').mockImplementation(() =>
            getHorizontalSliderRect(1000),
          );
          stubThumbs([20, 40, 60]);

          fireEvent.touchStart(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 200, clientY: 0 }]),
          );
          fireEvent.touchMove(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 500, clientY: 0 }]),
          );
          fireEvent.touchMove(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 550, clientY: 0 }]),
          );
          fireEvent.touchMove(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 800, clientY: 0 }]),
          );
          fireEvent.touchEnd(
            sliderControl,
            createTouches([{ identifier: 1, clientX: 800, clientY: 0 }]),
          );

          expect(getSliderValues()).toEqual([30, 50, 80]);
        });
      });
    });

    describe('positions the thumb when the controlled value changes externally', () => {
      it('single thumb', () => {
        function App() {
          const [val, setVal] = createSignal(20);
          return (
            <>
              <button onClick={() => setVal(55)} />
              <Slider.Root
                value={val()}
                onValueChange={(newVal) => setVal(newVal as number)}
                style={{
                  width: '100px',
                }}
              >
                <Slider.Control data-testid="control">
                  <Slider.Track>
                    <Slider.Indicator />
                    <Slider.Thumb data-testid="thumb" />
                  </Slider.Track>
                </Slider.Control>
              </Slider.Root>
            </>
          );
        }
        render(() => <App />);

        const thumb = screen.getByTestId('thumb');
        expect(getThumbStart(thumb)).toBe('20%');

        fireEvent.click(screen.getByRole('button'));
        expect(getThumbStart(thumb)).toBe('55%');
      });

      it('multiple thumbs', () => {
        function App() {
          const [val, setVal] = createSignal([20, 50]);
          return (
            <>
              <button onClick={() => setVal([33, 72])} />
              <Slider.Root
                value={val()}
                onValueChange={(newVal) => setVal(newVal as number[])}
                style={{
                  width: '100px',
                }}
              >
                <Slider.Control data-testid="control">
                  <Slider.Track>
                    <Slider.Indicator />
                    <Slider.Thumb data-testid="thumb" />
                    <Slider.Thumb data-testid="thumb" />
                  </Slider.Track>
                </Slider.Control>
              </Slider.Root>
            </>
          );
        }
        render(() => <App />);

        const [thumb1, thumb2] = screen.getAllByTestId('thumb');

        expect(getThumbStart(thumb1)).toBe('20%');
        expect(getThumbStart(thumb2)).toBe('50%');

        fireEvent.click(screen.getByRole('button'));
        expect(getThumbStart(thumb1)).toBe('33%');
        expect(getThumbStart(thumb2)).toBe('72%');
      });
    });

    it('thumb should not go out of bounds when the controlled value goes out of bounds', async () => {
      function App() {
        const [val, setVal] = createSignal(50);
        return (
          <>
            <button onClick={() => setVal(119.9)}>max</button>
            <button onClick={() => setVal(-7.31)}>min</button>
            <Slider.Root
              value={val()}
              onValueChange={setVal}
              min={0}
              max={100}
              style={{ width: '100px' }}
            >
              <Slider.Control data-testid="control">
                <Slider.Track>
                  <Slider.Indicator />
                  <Slider.Thumb data-testid="thumb" />
                </Slider.Track>
              </Slider.Control>
            </Slider.Root>
          </>
        );
      }
      const { user } = setup(() => <App />);

      const thumb = screen.getByTestId('thumb');
      expect(getThumbStart(thumb)).toBe('50%');

      await user.click(screen.getByRole('button', { name: 'max' }));
      expect(getThumbStart(thumb)).toBe('100%');

      await user.click(screen.getByRole('button', { name: 'min' }));
      expect(getThumbStart(thumb)).toBe('0%');
    });
  });
});
