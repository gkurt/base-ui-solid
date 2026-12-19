// Port of packages/react/src/collapsible/root/CollapsibleRoot.test.tsx
// Solid: rendered with `test-utils` and `fireEvent` (flushes after each event). Dropped:
// `React.StrictMode`. The `skipIf(isJSDOM)` groups run here: jsdom reports no CSS motion, so the
// panel unmounts synchronously on close.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, flush, render, screen } from 'test-utils';
import { Collapsible } from '..';
import { REASONS } from '../../internals/reasons';
import { describeConformance } from '../../../test/describeConformance';

const PANEL_CONTENT = 'This is panel content';

describe('<Collapsible.Root />', () => {
  describeConformance((props) => <Collapsible.Root {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div and forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => <Collapsible.Root data-testid="root" ref={(el) => (element = el)} />);
    expect(screen.getByTestId('root').tagName).toBe('DIV');
    expect(element).toBe(screen.getByTestId('root'));
  });

  describe('ARIA attributes', () => {
    it('sets ARIA attributes', () => {
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger />
          <Collapsible.Panel data-testid="panel" />
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button');
      const panel = screen.getByTestId('panel');

      expect(trigger).toHaveAttribute('aria-expanded');
      expect(trigger).toHaveAttribute('aria-controls');
      expect(trigger.getAttribute('aria-controls')).toBe(panel.getAttribute('id'));
    });

    it('references manual panel id in trigger aria-controls', () => {
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger />
          <Collapsible.Panel id="custom-panel-id" data-testid="panel" />
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button');
      const panel = screen.getByTestId('panel');

      expect(trigger).toHaveAttribute('aria-controls', 'custom-panel-id');
      expect(panel).toHaveAttribute('id', 'custom-panel-id');
    });

    it('unregisters and restores the generated panel id when the panel remounts', () => {
      const [panelMounted, setPanelMounted] = createSignal(true);
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger />
          <Show when={panelMounted()}>
            <Collapsible.Panel data-testid="panel" />
          </Show>
        </Collapsible.Root>
      ));
      const trigger = screen.getByRole('button');

      setPanelMounted(false);
      flush();
      expect(trigger).not.toHaveAttribute('aria-controls');

      setPanelMounted(true);
      flush();
      expect(trigger).toHaveAttribute('aria-controls', screen.getByTestId('panel').id);
    });

    it('follows a changing manual panel id', () => {
      const [id, setId] = createSignal<string | undefined>('first');
      render(() => (
        <Collapsible.Root defaultOpen>
          <Collapsible.Trigger />
          <Collapsible.Panel id={id()} data-testid="panel" />
        </Collapsible.Root>
      ));
      const trigger = screen.getByRole('button');
      expect(trigger).toHaveAttribute('aria-controls', 'first');

      setId('second');
      flush();
      expect(trigger).toHaveAttribute('aria-controls', 'second');
      expect(screen.getByTestId('panel')).toHaveAttribute('id', 'second');

      setId(undefined);
      flush();
      expect(trigger.getAttribute('aria-controls')).toBe(screen.getByTestId('panel').id);
      expect(screen.getByTestId('panel').id).not.toBe('');
    });
  });

  describe('collapsible status', () => {
    it('disabled status', () => {
      render(() => (
        <Collapsible.Root disabled>
          <Collapsible.Trigger />
          <Collapsible.Panel data-testid="panel" />
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button');

      expect(trigger).toHaveAttribute('data-disabled');
    });

    it('does not toggle or call onOpenChange when clicked while disabled', () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <Collapsible.Root disabled onOpenChange={handleOpenChange}>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger' });

      fireEvent.click(trigger);

      expect(handleOpenChange).not.toHaveBeenCalled();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });
  });

  describe('BaseUIChangeEventDetails', () => {
    it('calls onOpenChange with eventDetails', () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <Collapsible.Root onOpenChange={handleOpenChange}>
          <Collapsible.Trigger>Toggle</Collapsible.Trigger>
          <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Toggle' });
      fireEvent.click(trigger);

      expect(handleOpenChange.mock.calls.length).toBe(1);
      const [openArg, details] = handleOpenChange.mock.calls[0] as [boolean, any];
      expect(openArg).toBe(true);
      expect(details).not.toBe(undefined);
      expect(details.reason).toBe(REASONS.triggerPress);
      expect(details.event).toBeInstanceOf(MouseEvent);
      expect(details.isCanceled).toBe(false);
      expect(typeof details.cancel).toBe('function');
      expect(typeof details.allowPropagation).toBe('function');
    });

    it('eventDetails.cancel() prevents opening while uncontrolled', () => {
      const handleOpenChange = vi.fn(
        (_nextOpen: boolean, eventDetails: Collapsible.Root.ChangeEventDetails) => {
          eventDetails.cancel();
        },
      );

      render(() => (
        <Collapsible.Root onOpenChange={handleOpenChange}>
          <Collapsible.Trigger>Toggle</Collapsible.Trigger>
          <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Toggle' });
      fireEvent.click(trigger);

      expect(handleOpenChange).toHaveBeenCalledOnce();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });

    it('eventDetails.cancel() prevents closing while uncontrolled', () => {
      const handleOpenChange = vi.fn(
        (_nextOpen: boolean, eventDetails: Collapsible.Root.ChangeEventDetails) => {
          eventDetails.cancel();
        },
      );

      render(() => (
        <Collapsible.Root defaultOpen onOpenChange={handleOpenChange}>
          <Collapsible.Trigger>Toggle</Collapsible.Trigger>
          <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Toggle' });
      fireEvent.click(trigger);

      expect(handleOpenChange).toHaveBeenCalledOnce();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByText(PANEL_CONTENT)).not.toBe(null);
    });
  });

  describe('open state', () => {
    it('controlled trigger presses request open and close state changes', () => {
      function App() {
        const [open, setOpen] = createSignal(false);
        return (
          <Collapsible.Root open={open()} onOpenChange={(next) => setOpen(next)}>
            <Collapsible.Trigger>trigger</Collapsible.Trigger>
            <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
          </Collapsible.Root>
        );
      }

      render(() => <App />);

      const trigger = screen.getByRole('button', { name: 'trigger' });

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByText(PANEL_CONTENT)).not.toBe(null);

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });

    it('does not change controlled open state without an external update', () => {
      const handleOpenChange = vi.fn();

      render(() => (
        <Collapsible.Root open={false} onOpenChange={handleOpenChange}>
          <Collapsible.Trigger>trigger</Collapsible.Trigger>
          <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'trigger' });

      fireEvent.click(trigger);

      expect(handleOpenChange).toHaveBeenCalledOnce();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });

    it('controlled mode', () => {
      function App() {
        const [open, setOpen] = createSignal(false);
        return (
          <>
            <Collapsible.Root open={open()}>
              <Collapsible.Trigger>trigger</Collapsible.Trigger>
              <Collapsible.Panel>This is panel content</Collapsible.Panel>
            </Collapsible.Root>
            <button type="button" onClick={() => setOpen(!open())}>
              toggle
            </button>
          </>
        );
      }
      render(() => <App />);

      const externalTrigger = screen.getByRole('button', { name: 'toggle' });
      const trigger = screen.getByRole('button', { name: 'trigger' });

      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);

      fireEvent.click(externalTrigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger).toHaveAttribute('aria-controls');

      expect(screen.queryByText(PANEL_CONTENT)).not.toBe(null);
      expect(screen.queryByText(PANEL_CONTENT)).toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT)).toHaveAttribute('data-open');
      expect(trigger).toHaveAttribute('data-panel-open');

      fireEvent.click(externalTrigger);

      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });

    it('uncontrolled mode', () => {
      render(() => (
        <Collapsible.Root defaultOpen={false}>
          <Collapsible.Trigger />
          <Collapsible.Panel>This is panel content</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button');

      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger).toHaveAttribute('aria-controls');
      expect(screen.queryByText(PANEL_CONTENT)).not.toBe(null);
      expect(screen.queryByText(PANEL_CONTENT)).toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT)).toHaveAttribute('data-open');
      expect(trigger).toHaveAttribute('data-panel-open');

      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).not.toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });
  });

  describe('state callbacks', () => {
    it('passes state to class and style callbacks', () => {
      render(() => (
        <Collapsible.Root
          data-testid="root"
          class={(state) => (state.open ? 'root-open' : 'root-closed')}
          style={(state) => ({ opacity: state.open ? '1' : '0.5' })}
        >
          <Collapsible.Trigger
            class={(state) => (state.open ? 'trigger-open' : 'trigger-closed')}
            style={(state) => ({ opacity: state.open ? '1' : '0.5' })}
          >
            Trigger
          </Collapsible.Trigger>
          <Collapsible.Panel
            keepMounted
            data-testid="panel"
            class={(state) => (state.open ? 'panel-open' : 'panel-closed')}
            style={(state) => ({ opacity: state.open ? '1' : '0.5' })}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        </Collapsible.Root>
      ));

      const root = screen.getByTestId('root');
      const trigger = screen.getByRole('button', { name: 'Trigger' });
      const panel = screen.getByTestId('panel');

      expect(root).toHaveClass('root-closed');
      expect(root).toHaveStyle({ opacity: '0.5' });
      expect(trigger).toHaveClass('trigger-closed');
      expect(trigger).toHaveStyle({ opacity: '0.5' });
      expect(panel).toHaveClass('panel-closed');
      expect(panel).toHaveStyle({ opacity: '0.5' });

      fireEvent.click(trigger);

      expect(root).toHaveClass('root-open');
      expect(root).toHaveStyle({ opacity: '1' });
      expect(trigger).toHaveClass('trigger-open');
      expect(trigger).toHaveStyle({ opacity: '1' });
      expect(panel).toHaveClass('panel-open');
      expect(panel).toHaveStyle({ opacity: '1' });
    });
  });

  describe('keyboard interactions', () => {
    // Solid: jsdom does not synthesize a click from Enter/Space on a native button, so the
    // activation click is dispatched by hand, as the browser would.
    it.each([{ key: 'Enter' }, { key: ' ' }])(
      'key: "$key" does not toggle or call onOpenChange when disabled',
      ({ key }) => {
        const handleOpenChange = vi.fn();

        render(() => (
          <Collapsible.Root disabled onOpenChange={handleOpenChange}>
            <Collapsible.Trigger>Trigger</Collapsible.Trigger>
            <Collapsible.Panel>{PANEL_CONTENT}</Collapsible.Panel>
          </Collapsible.Root>
        ));

        const trigger = screen.getByRole('button');
        expect(trigger).toBeDisabled();

        fireEvent.keyDown(trigger, { key });
        fireEvent.keyUp(trigger, { key });

        expect(handleOpenChange).not.toHaveBeenCalled();
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
      },
    );

    it.each([{ key: 'Enter' }, { key: ' ' }])('key: "$key" should toggle the Collapsible', ({
      key,
    }) => {
      render(() => (
        <Collapsible.Root defaultOpen={false}>
          <Collapsible.Trigger>Trigger</Collapsible.Trigger>
          <Collapsible.Panel>This is panel content</Collapsible.Panel>
        </Collapsible.Root>
      ));

      const trigger = screen.getByRole('button');

      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);

      trigger.focus();
      expect(trigger).toHaveFocus();
      fireEvent.keyDown(trigger, { key });
      fireEvent.keyUp(trigger, { key });
      fireEvent.click(trigger);

      expect(trigger).toHaveAttribute('aria-controls');
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger).toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT)).toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT)).toHaveAttribute('data-open');

      fireEvent.keyDown(trigger, { key });
      fireEvent.keyUp(trigger, { key });
      fireEvent.click(trigger);

      expect(trigger).not.toHaveAttribute('aria-controls');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger).not.toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT)).toBe(null);
    });
  });
});
