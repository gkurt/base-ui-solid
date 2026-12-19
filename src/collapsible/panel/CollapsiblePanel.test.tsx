// Port of packages/react/src/collapsible/panel/CollapsiblePanel.test.tsx
// Solid: rendered with `test-utils`. Dropped: the `React.Activity` group (React-only) and
// server-side rendering (`renderToString`; the same initial-open keyframe suppression is checked
// on a client render here). Browser-only groups
// (`skipIf(isJSDOM)`) are ported where jsdom allows: motion is detected from inline styles,
// `scrollHeight` is stubbed, and jsdom has no `getAnimations`, so animations finish at once.
// `beforematch` is dispatched by hand.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Collapsible } from '..';
import { REASONS } from '../../internals/reasons';
import { describeConformance } from '../../../test/describeConformance';

const PANEL_CONTENT = 'This is panel content';

function fireBeforeMatch(element: Element) {
  fireEvent(
    element,
    new window.Event('beforematch', {
      bubbles: true,
      cancelable: false,
    }),
  );
}

function waitForAnimationFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });
}

async function waitForFrames(count = 2) {
  for (let i = 0; i < count; i += 1) {
    await waitForAnimationFrame();
    flush();
  }
}

describe('<Collapsible.Panel />', () => {
  describeConformance((props) => <Collapsible.Panel {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) => {
      return render(() => <Collapsible.Root defaultOpen>{node()}</Collapsible.Root>);
    },
  }));

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a div and forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Collapsible.Root defaultOpen>
        <Collapsible.Panel data-testid="panel" ref={(el) => (element = el)} />
      </Collapsible.Root>
    ));
    expect(screen.getByTestId('panel').tagName).toBe('DIV');
    expect(element).toBe(screen.getByTestId('panel'));
  });

  it('throws when rendered outside a Collapsible.Root', () => {
    expect(() => render(() => <Collapsible.Panel />)).toThrow(
      'CollapsibleRootContext is missing. Collapsible parts must be placed within <Collapsible.Root>.',
    );
  });

  it('warns when hiddenUntilFound overrides keepMounted={false}', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(() => (
      <Collapsible.Root>
        <Collapsible.Panel hiddenUntilFound keepMounted={false}>
          {PANEL_CONTENT}
        </Collapsible.Panel>
      </Collapsible.Root>
    ));

    expect(warnSpy).toHaveBeenCalledWith(
      'Base UI: The `keepMounted={false}` prop on `Collapsible.Panel` is ignored when `hiddenUntilFound` is enabled, since the panel must remain mounted while closed.',
    );
    expect(screen.getByText(PANEL_CONTENT).getAttribute('hidden')).toBe('until-found');
  });

  it('sets the size CSS variables to auto when not animating', () => {
    render(() => (
      <Collapsible.Root defaultOpen>
        <Collapsible.Panel data-testid="panel" />
      </Collapsible.Root>
    ));
    const panel = screen.getByTestId('panel');
    expect(panel.style.getPropertyValue('--collapsible-panel-height')).toBe('auto');
    expect(panel.style.getPropertyValue('--collapsible-panel-width')).toBe('auto');
  });

  describe('prop: keepMounted', () => {
    it('does not unmount the panel when true', () => {
      function App() {
        const [open, setOpen] = createSignal(false);
        return (
          <Collapsible.Root open={open()} onOpenChange={(next) => setOpen(next)}>
            <Collapsible.Trigger />
            <Collapsible.Panel keepMounted>{PANEL_CONTENT}</Collapsible.Panel>
          </Collapsible.Root>
        );
      }

      render(() => <App />);

      const trigger = screen.getByRole('button');

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).not.toBe(null);
      expect(screen.queryByText(PANEL_CONTENT)).not.toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT)).toHaveAttribute('data-closed');

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger.getAttribute('aria-controls')).toBe(
        screen.queryByText(PANEL_CONTENT)?.getAttribute('id'),
      );
      expect(screen.queryByText(PANEL_CONTENT)).toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT)).toHaveAttribute('data-open');
      expect(trigger).toHaveAttribute('data-panel-open');

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger.getAttribute('aria-controls')).toBe(null);
      expect(screen.queryByText(PANEL_CONTENT)).not.toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT)).toHaveAttribute('data-closed');
    });

    it('hides the panel after external controlled close when true and no animations are applied', () => {
      function App() {
        const [open, setOpen] = createSignal(false);

        return (
          <>
            <Collapsible.Root open={open()} onOpenChange={(next) => setOpen(next)}>
              <Collapsible.Trigger>Trigger</Collapsible.Trigger>
              <Collapsible.Panel keepMounted>{PANEL_CONTENT}</Collapsible.Panel>
            </Collapsible.Root>

            <button type="button" onClick={() => setOpen(!open())}>
              toggle externally
            </button>
          </>
        );
      }

      render(() => <App />);

      const trigger = screen.getByRole('button', { name: 'Trigger' });
      const externalTrigger = screen.getByRole('button', { name: 'toggle externally' });
      const panel = screen.getByText(PANEL_CONTENT);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(panel).toHaveAttribute('hidden');
      expect(panel).toHaveAttribute('data-closed');
      expect(panel).not.toHaveAttribute('data-ending-style');

      fireEvent.click(externalTrigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(panel).not.toHaveAttribute('hidden');
      expect(panel).toHaveAttribute('data-open');

      fireEvent.click(externalTrigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(panel).toHaveAttribute('hidden');
      expect(panel).toHaveAttribute('data-closed');
      expect(panel).not.toHaveAttribute('data-ending-style');
    });
  });

  it('unmounts a panel that mounts after the close has already entered the ending phase', async () => {
    const renderedStatuses: Array<Collapsible.Panel.State['transitionStatus']> = [];

    render(() => (
      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger>Trigger</Collapsible.Trigger>
        <Collapsible.Panel
          render={(props, state) => (
            <Show
              when={
                (renderedStatuses.push(state.transitionStatus),
                state.open || state.transitionStatus === 'ending')
              }
            >
              <div {...props} />
            </Show>
          )}
        >
          {PANEL_CONTENT}
        </Collapsible.Panel>
      </Collapsible.Root>
    ));

    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));

    await waitForFrames();

    expect(renderedStatuses).toContain('ending');
    expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
  });

  describe('CSS transitions', () => {
    it('applies data-starting-style while opening', () => {
      render(() => (
        <Collapsible.Root>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel style={{ 'transition-duration': '100ms' }} data-testid="panel">
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });

      fireEvent.click(trigger);

      const panel = screen.getByTestId('panel');

      expect(panel).toHaveAttribute('data-starting-style');
      expect(panel).toHaveAttribute('data-open');
    });

    it('measures the panel while opening and resets to auto once open', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120);
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(80);

      render(() => (
        <Collapsible.Root>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel style={{ 'transition-duration': '100ms' }} data-testid="panel">
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
      const panel = screen.getByTestId('panel');

      expect(panel.style.getPropertyValue('--collapsible-panel-height')).toBe('120px');
      expect(panel.style.getPropertyValue('--collapsible-panel-width')).toBe('80px');

      await waitFor(() => {
        flush();
        expect(panel).not.toHaveAttribute('data-starting-style');
        expect(panel.style.getPropertyValue('--collapsible-panel-height')).toBe('auto');
      });
    });

    it('restores a measured height before applying closing transition styles', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120);

      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel style={{ 'transition-duration': '100ms' }} data-testid="panel">
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });
      const panel = screen.getByTestId('panel');

      expect(panel.style.getPropertyValue('--collapsible-panel-height')).toBe('auto');

      fireEvent.click(trigger);

      // Both hold only mid-transition, so check them in one snapshot.
      await waitFor(() => {
        flush();
        expect({
          endingStyle: panel.hasAttribute('data-ending-style'),
          height: panel.style.getPropertyValue('--collapsible-panel-height'),
        }).toEqual({ endingStyle: true, height: '120px' });
      });

      // jsdom has no `getAnimations`, so the close finishes once the ending frame has passed.
      await waitFor(() => {
        flush();
        expect(screen.queryByTestId('panel')).toBe(null);
      });
    });

    it('unmounts a zero-size panel without waiting for unrelated transitions', async () => {
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            style={{ 'transition-duration': '10s', 'transition-property': 'opacity' }}
            data-testid="panel"
          />
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });

      expect(screen.getByTestId('panel')).toHaveAttribute('data-open');

      fireEvent.click(trigger);
      await waitForFrames();

      expect(screen.queryByTestId('panel')).toBe(null);
    });

    it('finishes closing when the render function removes the panel element', async () => {
      const onOpenChange = vi.fn();

      render(() => (
        <Collapsible.Root defaultOpen onOpenChange={onOpenChange}>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            render={(props, state) => (
              <Show when={state.open}>
                <div {...props} />
              </Show>
            )}
            style={{ 'transition-duration': '100ms' }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });

      expect(screen.getByText(PANEL_CONTENT)).toHaveAttribute('data-open');

      fireEvent.click(trigger);
      await waitForFrames();

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
      expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
      // Closing settles even though no element is left to animate.
      expect(trigger).not.toHaveAttribute('data-ending-style');
    });

    it('preserves inline alignment styles while measuring an opening panel', async () => {
      render(() => (
        <Collapsible.Root>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            style={{ 'transition-duration': '100ms', 'justify-content': 'center' }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
      const panel = screen.getByTestId('panel');

      await waitFor(() => {
        flush();
        expect(panel).toHaveAttribute('data-open');
        expect(panel).not.toHaveAttribute('data-starting-style');
      });
      expect(panel.style.justifyContent).toBe('center');
    });
  });

  describe('CSS animations', () => {
    it('does not run the mount animation when initially open', () => {
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            style={{
              'animation-duration': '100ms',
              'animation-name': 'panel-slide-down',
            }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const panel = screen.getByTestId('panel');

      expect(panel.style.animationName).toBe('none');
      expect(panel.style.animationDuration).toBe('100ms');
    });

    it('still animates on close and reopen after being initially open', async () => {
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            keepMounted
            style={{
              'animation-duration': '100ms',
              'animation-name': 'panel-slide',
            }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });
      const panel = screen.getByTestId('panel');
      expect(panel.style.animationName).toBe('none');

      fireEvent.click(trigger);
      expect(panel.style.animationName).toBe('panel-slide');

      await waitFor(() => {
        flush();
        expect(panel).toHaveAttribute('hidden');
      });

      fireEvent.click(trigger);
      expect(panel).toHaveAttribute('data-open');
      expect(panel.style.animationName).toBe('panel-slide');
    });
  });

  describe('prop: hiddenUntilFound', () => {
    it('uses `hidden="until-found" to hide panel when true', () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <Collapsible.Root defaultOpen={false} onOpenChange={handleOpenChange}>
          <Collapsible.Trigger />
          <Collapsible.Panel hiddenUntilFound keepMounted>
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const panel = screen.getByText(PANEL_CONTENT);
      expect(panel).toHaveAttribute('hidden', 'until-found');

      fireBeforeMatch(panel);

      expect(handleOpenChange.mock.calls.length).toBe(1);
      expect(handleOpenChange.mock.calls[0][1].reason).toBe(REASONS.none);
      expect(panel).toHaveAttribute('data-open');
      expect(panel).not.toHaveAttribute('hidden');
    });

    it('persists data-starting-style while hidden with a transition', () => {
      render(() => (
        <Collapsible.Root>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            hiddenUntilFound
            style={{ 'transition-duration': '999ms' }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      expect(screen.getByTestId('panel')).toHaveAttribute('data-starting-style');
    });

    it('expands the panel while beforematch is being dispatched', () => {
      render(() => (
        <Collapsible.Root>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            hiddenUntilFound
            style={{ 'transition-duration': '999ms' }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const panel = screen.getByTestId('panel');

      expect(panel).toHaveAttribute('data-starting-style');

      let startingStyleWhenRevealed: boolean | undefined;

      // Registered after the component's own listener, so this observes the panel
      // from where the browser does: the same task, once `beforematch` handling is
      // done.
      panel.addEventListener('beforematch', () => {
        startingStyleWhenRevealed = panel.hasAttribute('data-starting-style');
        panel.removeAttribute('hidden');
      });

      fireBeforeMatch(panel);

      expect(startingStyleWhenRevealed).toBe(false);
    });

    it('does not open or suppress the next trigger open when beforematch is canceled', async () => {
      const handleOpenChange = vi.fn(
        (_nextOpen: boolean, eventDetails: Collapsible.Root.ChangeEventDetails) => {
          if (eventDetails.reason === REASONS.none) {
            eventDetails.cancel();
          }
        },
      );

      render(() => (
        <Collapsible.Root onOpenChange={handleOpenChange}>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            hiddenUntilFound
            keepMounted
            // Verifies canceled beforematch does not install the temporary 0s override.
            style={{ 'transition-duration': '123ms' }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const panel = screen.getByTestId('panel');
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      fireBeforeMatch(panel);
      // The browser drops `hidden` as part of revealing the match, regardless of
      // what the event handler decided.
      panel.removeAttribute('hidden');

      expect(handleOpenChange).toHaveBeenCalledOnce();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(panel).toHaveAttribute('data-closed');
      // A canceled reveal must leave the collapsed styles in place.
      expect(panel).toHaveAttribute('data-starting-style');

      // A canceled reveal must also stay hidden and searchable.
      await waitFor(() => {
        expect(panel).toHaveAttribute('hidden', 'until-found');
      });

      fireEvent.click(trigger);

      expect(handleOpenChange).toHaveBeenCalledTimes(2);
      expect(panel).toHaveAttribute('data-open');
      expect(panel.style.transitionDuration).toBe('123ms');
    });

    it('re-collapses the panel when the open state never arrives', async () => {
      function App() {
        const [open, setOpen] = createSignal(false);

        return (
          <Collapsible.Root
            open={open()}
            onOpenChange={(nextOpen, eventDetails) => {
              // Opts out of find-in-page reveals while still honoring the trigger.
              if (eventDetails.reason === REASONS.none) {
                return;
              }

              setOpen(nextOpen);
            }}
          >
            <Collapsible.Trigger>Trigger</Collapsible.Trigger>
            <Collapsible.Panel
              data-testid="panel"
              hiddenUntilFound
              style={{ 'transition-duration': '123ms' }}
            >
              {PANEL_CONTENT}
            </Collapsible.Panel>
          </Collapsible.Root>
        );
      }

      render(() => <App />);

      const panel = screen.getByTestId('panel');

      expect(panel).toHaveAttribute('data-starting-style');

      fireBeforeMatch(panel);
      // The browser drops `hidden` as part of revealing the match.
      panel.removeAttribute('hidden');
      expect(panel).not.toHaveAttribute('data-starting-style');

      // Solid renders the same props while the panel stays closed, so it cannot
      // restore the collapsed styles or the `hidden` state on its own.
      await waitFor(() => {
        expect(panel).toHaveAttribute('hidden', 'until-found');
      });
      expect(panel).toHaveAttribute('data-starting-style');

      // The reveal never opened the panel, so it must not consume the motion of the
      // next ordinary open.
      fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));

      expect(panel).toHaveAttribute('data-open');
      expect(panel.style.transitionDuration).toBe('123ms');
    });

    it('skips the open motion once after a beforematch open', () => {
      render(() => (
        <Collapsible.Root>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel
            data-testid="panel"
            hiddenUntilFound
            style={{ 'transition-duration': '123ms' }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const panel = screen.getByTestId('panel');
      fireBeforeMatch(panel);

      expect(panel).toHaveAttribute('data-open');
      expect(panel.style.transitionDuration).toBe('0s');
      // Forced to idle: no starting style for an instant reveal.
      expect(panel).not.toHaveAttribute('data-starting-style');

      fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
      // The authored duration is restored before the close is detected.
      expect(panel.style.transitionDuration).toBe('123ms');
    });
  });
});
