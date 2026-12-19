// Port of packages/react/src/slider/label/SliderLabel.test.tsx
// Dropped: the `prop: render` cases: they read the id off a React element passed to `render`,
// which has no Solid counterpart (render functions are opaque).
// `ReactDOM.createPortal` becomes `<Portal mount>`.
import { describe, it, expect } from 'vitest';
import type { JSX } from '@solidjs/web';
import { Portal } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { flush, render, screen, within } from 'test-utils';
import { Slider } from '..';
import { Field } from '../../field';
import { describeConformance } from '../../../test/describeConformance';

function setup(ui: () => JSX.Element, options?: Parameters<typeof render>[1]) {
  const user = userEvent.setup();
  const result = render(ui, options);
  return {
    ...result,
    user: {
      async click(element: Element) {
        await user.click(element);
        flush();
      },
    },
  };
}

describe('<Slider.Label />', () => {
  describeConformance((props) => <Slider.Label {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Slider.Root defaultValue={50}>
          {node()}
          <Slider.Control>
            <Slider.Thumb />
          </Slider.Control>
        </Slider.Root>
      ));
    },
  }));

  it('focuses the registered thumb when composed within a Field', async () => {
    const { user } = setup(() => (
      <Field.Root>
        <Slider.Root defaultValue={50}>
          <Slider.Label data-testid="label">Volume</Slider.Label>
          <Slider.Control>
            <input aria-label="Unrelated range" type="range" />
            <Slider.Thumb />
          </Slider.Control>
        </Slider.Root>
      </Field.Root>
    ));

    await user.click(screen.getByTestId('label'));

    expect(screen.getByRole('slider', { name: 'Volume' })).toHaveFocus();
    expect(screen.getByRole('slider', { name: 'Unrelated range' })).not.toHaveFocus();
  });

  it('focuses the thumb in its shadow root when the outer document has a matching ID', async () => {
    const host = document.createElement('div');
    const shadowRoot = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadowRoot.appendChild(container);
    document.body.appendChild(host);

    try {
      const { user, unmount } = setup(() => (
        <>
          <input aria-label="Unrelated control" />
          <Portal mount={container}>
            <Field.Root>
              <Slider.Root defaultValue={50}>
                <Slider.Label>Volume</Slider.Label>
                <Slider.Control>
                  <Slider.Thumb />
                </Slider.Control>
              </Slider.Root>
            </Field.Root>
          </Portal>
        </>
      ));

      try {
        const thumb = within(container).getByRole('slider', { name: 'Volume' });
        const unrelatedControl = screen.getByRole('textbox', { name: 'Unrelated control' });
        expect(thumb.id).not.toBe('');
        unrelatedControl.id = thumb.id;

        await user.click(within(container).getByText('Volume'));

        expect(shadowRoot.activeElement).toBe(thumb);
        expect(unrelatedControl).not.toHaveFocus();
      } finally {
        unmount();
      }
    } finally {
      host.remove();
    }
  });

  it('focuses a thumb in the light DOM from a label in a shadow root', async () => {
    const host = document.createElement('div');
    const shadowRoot = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadowRoot.appendChild(container);
    document.body.appendChild(host);

    try {
      const { user, unmount } = setup(() => (
        <Field.Root>
          <Slider.Root defaultValue={50}>
            <Portal mount={container}>
              <Slider.Label>Volume</Slider.Label>
            </Portal>
            <Slider.Control>
              <input aria-label="Unrelated range" type="range" />
              <Slider.Thumb />
            </Slider.Control>
          </Slider.Root>
        </Field.Root>
      ));

      try {
        await user.click(within(container).getByText('Volume'));

        expect(screen.getAllByRole('slider')[1]).toHaveFocus();
      } finally {
        unmount();
      }
    } finally {
      host.remove();
    }
  });

  it('does not throw when the label is clicked in a detached root', () => {
    const container = document.createElement('div');

    const { unmount } = render(
      () => (
        <Field.Root>
          <Slider.Root defaultValue={50}>
            <Slider.Label>Volume</Slider.Label>
            <Slider.Control>
              <Slider.Thumb />
            </Slider.Control>
          </Slider.Root>
        </Field.Root>
      ),
      { container },
    );

    const errors: ErrorEvent[] = [];
    function handleError(event: ErrorEvent) {
      event.preventDefault();
      errors.push(event);
    }
    window.addEventListener('error', handleError);

    try {
      within(container).getByText('Volume').click();
      flush();

      expect(errors).toHaveLength(0);
    } finally {
      window.removeEventListener('error', handleError);
      unmount();
    }
  });

  it('does nothing when a Field slider has no thumb to focus', async () => {
    const { user } = setup(() => (
      <Field.Root>
        <Slider.Root defaultValue={50}>
          <Slider.Label data-testid="label">Volume</Slider.Label>
          <Slider.Control />
        </Slider.Root>
      </Field.Root>
    ));

    await user.click(screen.getByTestId('label'));

    expect(document.body).toHaveFocus();
  });
});
