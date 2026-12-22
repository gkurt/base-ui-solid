// Port of packages/react/src/tooltip/trigger/TooltipTrigger.test.tsx
//
// Solid: rewritten against `test-utils`. Adds Solid-only cases for a trigger whose `render` props are spread
// on another part (Button, Toggle, other popups' triggers): no dev diagnostics on mount, and props
// that change later reach the inner part.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { fireEvent, flush, isJSDOM, render, resetBrowserPointer, screen, waitFor } from 'test-utils';
import { Tooltip } from '..';
import { Toolbar } from '../../toolbar';
import { Button } from '../../button';
import { Toggle } from '../../toggle';
import { Menu } from '../../menu';
import { Popover } from '../../popover';
import { Select } from '../../select';
import { Combobox } from '../../combobox';
import { attribution } from 'solid-js/attribution';
import { describeConformance } from '../../../test/describeConformance';

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
  flush();
}

async function wait(ms: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  flush();
}

describe('<Tooltip.Trigger />', () => {
  // Tests here hover triggers with the real pointer and leave it resting on one, which the next
  // render would put a fresh trigger under, opening the tooltip before the test interacts.
  beforeEach(resetBrowserPointer);

  describeConformance((props) => <Tooltip.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    render(node) {
      return render(() => <Tooltip.Root>{node()}</Tooltip.Root>);
    },
  }));

  it('throws a descriptive error when rendered without a root or a handle', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Tooltip.Trigger>Trigger</Tooltip.Trigger>)).toThrow(
        '<Tooltip.Trigger> must be either used within a <Tooltip.Root> component or provided with a handle.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('removes `data-popup-open` as soon as `open` becomes false', async () => {
    function TooltipWithPreventedUnmount() {
      const [open, setOpen] = createSignal(false);

      return (
        <Tooltip.Root
          open={open()}
          onOpenChange={(nextOpen, eventDetails) => {
            if (!nextOpen) {
              eventDetails.preventUnmountOnClose();
            }
            setOpen(nextOpen);
          }}
        >
          <Tooltip.Trigger
            data-testid="trigger"
            delay={0}
            closeDelay={0}
            style={{ 'pointer-events': 'none' }}
          >
            Trigger
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup>Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      );
    }

    render(() => <TooltipWithPreventedUnmount />);
    const trigger = screen.getByTestId('trigger');

    fireEvent.mouseEnter(trigger);
    fireEvent.mouseMove(trigger);
    await flushMicrotasks();
    expect(trigger).toHaveAttribute('data-popup-open');
    expect(screen.getByText('Content')).not.toBe(null);

    fireEvent.mouseLeave(trigger);
    await flushMicrotasks();
    expect(trigger).not.toHaveAttribute('data-popup-open');
    expect(screen.getByText('Content')).not.toBe(null);
  });

  it('opens when the rendered trigger element has its own id', async () => {
    const user = userEvent.setup();
    render(() => (
      <Tooltip.Root>
        <Tooltip.Trigger
          delay={0}
          closeDelay={0}
          render={(props) => (
            <button {...props} id="custom-button" data-testid="trigger" type="button" />
          )}
        >
          Trigger
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner>
            <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    ));

    const trigger = screen.getByTestId('trigger');

    expect(trigger).toHaveAttribute('id', 'custom-button');

    await user.hover(trigger);

    await waitFor(() => {
      expect(screen.getByTestId('popup')).not.toBe(null);
    });
    expect(trigger).toHaveAttribute('data-popup-open');
  });

  it.skipIf(isJSDOM)(
    'opens on delayed hover when rendered as a disabled toolbar button',
    async () => {
      const user = userEvent.setup();
      render(() => (
        <Toolbar.Root>
          <Tooltip.Root>
            <Tooltip.Trigger
              delay={20}
              render={(props) => <Toolbar.Button {...(props as any)} disabled data-testid="trigger" />}
            >
              Push
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Positioner>
                <Tooltip.Popup data-testid="popup">Nothing to push</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
        </Toolbar.Root>
      ));

      const trigger = screen.getByTestId('trigger');

      expect(trigger).not.toHaveAttribute('disabled');
      expect(trigger).toHaveAttribute('aria-disabled', 'true');

      await user.hover(trigger);

      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toBe(null);
      });
    },
  );

  describe('once the tooltip has unmounted', () => {
    it('stays closed when focus returns to the trigger after leaving the window', async () => {
      const user = userEvent.setup();
      render(() => (
        <Tooltip.Root>
          <Tooltip.Trigger>Trigger</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      await user.keyboard('[Tab]');
      expect(trigger).toHaveFocus();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });

      await user.keyboard('[Escape]');
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      // Leaving the window blurs the trigger, then the window, while the trigger stays the
      // active element; coming back focuses the window, then the trigger.
      fireEvent.blur(trigger);
      fireEvent.blur(window);
      fireEvent.focus(window);
      fireEvent.focus(trigger);
      await wait(50);

      expect(screen.queryByTestId('popup')).toBe(null);
    });

    it('does not request an open when its previously active trigger is hovered while the tooltip is open without a trigger', async () => {
      const user = userEvent.setup();
      const onOpenChange = vi.fn();

      function App() {
        const [open, setOpen] = createSignal(false);
        return (
          <>
            <button type="button" onClick={() => setOpen(true)}>
              Open externally
            </button>
            <Tooltip.Root
              open={open()}
              onOpenChange={(nextOpen, eventDetails) => {
                onOpenChange(nextOpen, eventDetails);
                setOpen(nextOpen);
              }}
            >
              <Tooltip.Trigger delay={50}>Trigger</Tooltip.Trigger>
              <Tooltip.Trigger delay={50}>Other trigger</Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Positioner>
                  <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
                </Tooltip.Positioner>
              </Tooltip.Portal>
            </Tooltip.Root>
          </>
        );
      }

      render(() => <App />);
      const trigger = screen.getByRole('button', { name: 'Trigger' });

      trigger.focus();
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      trigger.blur();
      flush();
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).toBe(null);
      });

      await user.click(screen.getByRole('button', { name: 'Open externally' }));
      await waitFor(() => {
        expect(screen.queryByTestId('popup')).not.toBe(null);
      });
      onOpenChange.mockClear();

      await user.hover(trigger);
      await wait(100);

      expect(onOpenChange).not.toHaveBeenCalled();
    });
  });
});

// Solid-only: the props handed to `render` are a live props object. Spreading them on another part
// must not trip Solid's dev diagnostics (STRICT_READ_UNTRACKED from presence checks at setup), and
// what changes later must still reach the inner part.
describe('<Tooltip.Trigger /> composed with another part', () => {
  function collectWarnings() {
    const messages: string[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation((...args) => {
      messages.push(args.map(String).join(' '));
    });
    const error = vi.spyOn(console, 'error').mockImplementation((...args) => {
      messages.push(args.map(String).join(' '));
    });
    return {
      messages,
      restore() {
        warn.mockRestore();
        error.mockRestore();
      },
    };
  }

  const parts = {
    Button: () => (
      <Tooltip.Root>
        <Tooltip.Trigger render={(props) => <Button {...props}>x</Button>} />
      </Tooltip.Root>
    ),
    Toggle: () => (
      <Tooltip.Root>
        <Tooltip.Trigger render={(props) => <Toggle {...props}>x</Toggle>} />
      </Tooltip.Root>
    ),
    'Menu.Trigger': () => (
      <Menu.Root>
        <Tooltip.Root>
          <Tooltip.Trigger render={(props) => <Menu.Trigger {...props}>x</Menu.Trigger>} />
        </Tooltip.Root>
      </Menu.Root>
    ),
    'Popover.Trigger': () => (
      <Popover.Root>
        <Tooltip.Root>
          <Tooltip.Trigger render={(props) => <Popover.Trigger {...props}>x</Popover.Trigger>} />
        </Tooltip.Root>
      </Popover.Root>
    ),
    'Select.Trigger': () => (
      <Select.Root>
        <Tooltip.Root>
          <Tooltip.Trigger render={(props) => <Select.Trigger {...props}>x</Select.Trigger>} />
        </Tooltip.Root>
      </Select.Root>
    ),
    'Combobox.Trigger': () => (
      <Combobox.Root>
        <Tooltip.Root>
          <Tooltip.Trigger render={(props) => <Combobox.Trigger {...props}>x</Combobox.Trigger>} />
        </Tooltip.Root>
      </Combobox.Root>
    ),
  };

  it.each(Object.keys(parts) as Array<keyof typeof parts>)(
    'logs no Solid dev diagnostics when spread on %s',
    (name) => {
      const warnings = collectWarnings();
      try {
        render(parts[name]);
        flush();
      } finally {
        warnings.restore();
      }
      expect(warnings.messages).toEqual([]);
    },
  );

  it('passes later changes through to a Button', () => {
    const [open, setOpen] = createSignal(false);
    const [disabled, setDisabled] = createSignal(false);
    render(() => (
      <Tooltip.Root open={open()}>
        <Tooltip.Trigger
          render={(props) => (
            <Button {...props} disabled={disabled()}>
              x
            </Button>
          )}
        />
      </Tooltip.Root>
    ));
    const button = screen.getByRole('button');
    expect(button).not.toHaveAttribute('data-popup-open');
    expect(button).not.toHaveAttribute('disabled');

    setOpen(true);
    flush();
    expect(button).toHaveAttribute('data-popup-open');

    setDisabled(true);
    flush();
    expect(button).toHaveAttribute('disabled');

    setOpen(false);
    flush();
    expect(button).not.toHaveAttribute('data-popup-open');
  });

  it('passes later changes through to a Toggle', () => {
    const [disabled, setDisabled] = createSignal(false);
    const [pressed, setPressed] = createSignal(false);
    render(() => (
      <Tooltip.Root>
        <Tooltip.Trigger
          render={(props) => (
            <Toggle {...props} disabled={disabled()} pressed={pressed()}>
              x
            </Toggle>
          )}
        />
      </Tooltip.Root>
    ));
    const toggle = screen.getByRole('button');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    setPressed(true);
    setDisabled(true);
    flush();
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveAttribute('disabled');
  });

  it.each([
    [
      'Menu.Trigger',
      (open: () => boolean) => (
        <Menu.Root open={open()}>
          <Tooltip.Root>
            <Tooltip.Trigger render={(props) => <Menu.Trigger {...props} data-testid="trigger">x</Menu.Trigger>} />
          </Tooltip.Root>
        </Menu.Root>
      ),
    ],
    [
      'Popover.Trigger',
      (open: () => boolean) => (
        <Popover.Root open={open()}>
          <Tooltip.Root>
            <Tooltip.Trigger render={(props) => <Popover.Trigger {...props} data-testid="trigger">x</Popover.Trigger>} />
          </Tooltip.Root>
        </Popover.Root>
      ),
    ],
    [
      'Select.Trigger',
      (open: () => boolean) => (
        <Select.Root open={open()}>
          <Tooltip.Root>
            <Tooltip.Trigger render={(props) => <Select.Trigger {...props} data-testid="trigger">x</Select.Trigger>} />
          </Tooltip.Root>
        </Select.Root>
      ),
    ],
    [
      'Combobox.Trigger',
      (open: () => boolean) => (
        <Combobox.Root open={open()}>
          <Tooltip.Root>
            <Tooltip.Trigger
              render={(props) => (
              <Combobox.Trigger {...props} data-testid="trigger">
                x
              </Combobox.Trigger>
            )}
            />
          </Tooltip.Root>
        </Combobox.Root>
      ),
    ],
  ])('passes its own popup state through to a %s', (_name, ui) => {
    const [open, setOpen] = createSignal(false);
    render(() => ui(open));
    const trigger = screen.getByTestId('trigger');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('data-popup-open');

    setOpen(true);
    flush();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('data-popup-open');
  });
});

// Solid-only: a rendered element can carry an id other than the one the trigger registered under
// (its own `id`, or a part that replaces the handed `id`). The store records the registered id
// when the popup opens from that element; matching it from the Root's effect afterwards wrote
// `activeTriggerId` back into the effect's own input, which Solid's attribution reports
// (EFFECT_WRITES_OWN_SOURCE, EFFECT_RELAY_TEAR).
describe('<Tooltip.Trigger /> rendering an element with another id', () => {
  it.each([
    [
      'a native button with its own id',
      (props: any) => <button {...props} id="custom-button" data-testid="trigger" type="button" />,
    ],
    [
      'a Select.Trigger whose id is replaced',
      (props: any) => (
        <Select.Root>
          <Select.Trigger {...props} id={undefined} data-testid="trigger">
            x
          </Select.Trigger>
        </Select.Root>
      ),
    ],
  ])('records the registered trigger id when opened from %s', async (_name, renderTrigger) => {
    const messages: string[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation((...args) => {
      messages.push(args.map(String).join(' '));
    });
    const release = attribution.enable();
    try {
      const user = userEvent.setup();
      render(() => (
        <Tooltip.Root>
          <Tooltip.Trigger delay={0} closeDelay={0} render={renderTrigger} />
          <Tooltip.Portal>
            <Tooltip.Positioner>
              <Tooltip.Popup data-testid="popup">Content</Tooltip.Popup>
            </Tooltip.Positioner>
          </Tooltip.Portal>
        </Tooltip.Root>
      ));
      const trigger = screen.getByTestId('trigger');

      await user.hover(trigger);
      await waitFor(() => {
        expect(screen.getByTestId('popup')).not.toBe(null);
      });
      expect(trigger).toHaveAttribute('data-popup-open');
    } finally {
      release();
      warn.mockRestore();
    }
    expect(messages.filter((message) => message.includes('activeTriggerId'))).toEqual([]);
  });
});
