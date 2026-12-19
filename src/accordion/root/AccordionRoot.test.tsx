// Port of packages/react/src/accordion/root/AccordionRoot.test.tsx
// Solid: rendered with `test-utils`; `setProps`/`rerender`/`useState` become signals,
// `user.pointer` becomes `fireEvent.click`, and React-element `render` props become render
// functions. Dropped: `React.StrictMode` and the hydration case (`renderToString`). The upstream
// `skipIf(isJSDOM)` groups are ported: they only rely on clicks and keys, which jsdom dispatches.
// Native-button keyboard activation is the browser's own behavior (jsdom does not synthesize the
// click), so the keyboard cases use non-native triggers.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Accordion } from '..';
import { REASONS } from '../../internals/reasons';
import { describeConformance } from '../../../test/describeConformance';

const PANEL_CONTENT_1 = 'Panel contents 1';
const PANEL_CONTENT_2 = 'Panel contents 2';

function click(element: Element) {
  fireEvent.click(element);
  flush();
}

function press(element: Element, key: string) {
  fireEvent.keyDown(element, { key });
  fireEvent.keyUp(element, { key });
  flush();
}

function TwoItems(props: { root?: Accordion.Root.Props; first?: unknown; second?: unknown }) {
  return (
    <Accordion.Root {...props.root}>
      <Accordion.Item value={props.first}>
        <Accordion.Header>
          <Accordion.Trigger>Trigger 1</Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
      </Accordion.Item>
      <Accordion.Item value={props.second}>
        <Accordion.Header>
          <Accordion.Trigger>Trigger 2</Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Panel>{PANEL_CONTENT_2}</Accordion.Panel>
      </Accordion.Item>
    </Accordion.Root>
  );
}

function OneItem(props: { root?: Accordion.Root.Props; item?: Accordion.Item.Props }) {
  return (
    <Accordion.Root {...props.root}>
      <Accordion.Item value={0} {...props.item}>
        <Accordion.Header>
          <Accordion.Trigger>Trigger 1</Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
      </Accordion.Item>
    </Accordion.Root>
  );
}

describe('<Accordion.Root />', () => {
  describeConformance((props) => <Accordion.Root {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div and forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => <Accordion.Root data-testid="root" ref={(el) => (element = el)} />);
    expect(screen.getByTestId('root').tagName).toBe('DIV');
    expect(element).toBe(screen.getByTestId('root'));
  });

  it('warns when hiddenUntilFound overrides keepMounted={false}', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      render(() => (
        <Accordion.Root hiddenUntilFound keepMounted={false}>
          <Accordion.Item>
            <Accordion.Panel>Panel</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      expect(warnSpy).toHaveBeenCalledWith(
        'Base UI: The `keepMounted={false}` prop on `Accordion.Root` is ignored when `hiddenUntilFound` is enabled, since panels must remain mounted while closed.',
      );
      expect(screen.getByText('Panel').getAttribute('hidden')).toBe('until-found');
    } finally {
      warnSpy.mockRestore();
    }
  });

  describe('ARIA attributes', () => {
    it('renders correct ARIA attributes', () => {
      render(() => <OneItem root={{ defaultValue: [0] }} />);

      const trigger = screen.getByRole('button');
      const panel = screen.queryByText(PANEL_CONTENT_1) as HTMLElement;

      expect(trigger).toHaveAttribute('aria-controls');
      expect(panel.getAttribute('id')).toBe(trigger.getAttribute('aria-controls'));
      expect(panel).toHaveAttribute('role', 'region');
      expect(trigger.getAttribute('id')).toBe(panel.getAttribute('aria-labelledby'));
    });

    it('references manual panel id in trigger aria-controls', () => {
      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel id="custom-panel-id">{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const trigger = screen.getByRole('button');
      const panel = screen.queryByText(PANEL_CONTENT_1) as HTMLElement;

      expect(trigger).toHaveAttribute('aria-controls', 'custom-panel-id');
      expect(panel).toHaveAttribute('id', 'custom-panel-id');
    });

    it('references manual trigger id in panel aria-labelledby', () => {
      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger id="custom-trigger-id">Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      expect(screen.getByText(PANEL_CONTENT_1)).toHaveAttribute(
        'aria-labelledby',
        'custom-trigger-id',
      );
    });

    it('updates panel labeling when a manual trigger id is added or changed', async () => {
      const [triggerId, setTriggerId] = createSignal<string | undefined>();

      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger id={triggerId()}>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger 1' });
      const panel = screen.getByText(PANEL_CONTENT_1);

      expect(trigger).toHaveAttribute('id');
      expect(panel).toHaveAttribute('aria-labelledby', trigger.id);

      setTriggerId('custom-trigger-id-1');
      flush();

      await waitFor(() => {
        expect(panel).toHaveAttribute('aria-labelledby', 'custom-trigger-id-1');
      });
      expect(trigger).toHaveAttribute('id', 'custom-trigger-id-1');

      setTriggerId('custom-trigger-id-2');
      flush();

      await waitFor(() => {
        expect(panel).toHaveAttribute('aria-labelledby', 'custom-trigger-id-2');
      });
      expect(trigger).toHaveAttribute('id', 'custom-trigger-id-2');
    });

    it('restores panel labeling when a manual trigger id is removed', async () => {
      const [triggerId, setTriggerId] = createSignal<string | undefined>('custom-trigger-id');

      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger id={triggerId()}>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const trigger = screen.getByRole('button', { name: 'Trigger 1' });
      const panel = screen.getByText(PANEL_CONTENT_1);

      expect(panel).toHaveAttribute('aria-labelledby', 'custom-trigger-id');

      setTriggerId(undefined);
      flush();

      await waitFor(() => {
        expect(panel.getAttribute('aria-labelledby')).toMatch(/^base-ui-/);
      });
      expect(trigger).toHaveAttribute('id', panel.getAttribute('aria-labelledby'));
    });

    it('unregisters generated part ids when the trigger or panel unmounts', () => {
      const [parts, setParts] = createSignal<'both' | 'trigger' | 'panel'>('both');

      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Show when={parts() !== 'panel'}>
                <Accordion.Trigger>Trigger 1</Accordion.Trigger>
              </Show>
            </Accordion.Header>
            <Show when={parts() !== 'trigger'}>
              <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
            </Show>
          </Accordion.Item>
        </Accordion.Root>
      ));

      setParts('panel');
      flush();
      expect(screen.getByText(PANEL_CONTENT_1)).not.toHaveAttribute('aria-labelledby');

      setParts('both');
      flush();
      let trigger = screen.getByRole('button', { name: 'Trigger 1' });
      let panel = screen.getByText(PANEL_CONTENT_1);
      expect(panel).toHaveAttribute('aria-labelledby', trigger.id);

      setParts('trigger');
      flush();
      expect(screen.getByRole('button', { name: 'Trigger 1' })).not.toHaveAttribute(
        'aria-controls',
      );

      setParts('both');
      flush();
      trigger = screen.getByRole('button', { name: 'Trigger 1' });
      panel = screen.getByText(PANEL_CONTENT_1);
      expect(trigger).toHaveAttribute('aria-controls', panel.id);
    });
  });

  describe('uncontrolled', () => {
    it('open state', () => {
      render(() => <OneItem />);

      const trigger = screen.getByRole('button');

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);

      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger).toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT_1)).not.toBe(null);
      expect(screen.queryByText(PANEL_CONTENT_1)).toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');

      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
    });

    describe('prop: defaultValue', () => {
      it('custom item value', () => {
        render(() => <TwoItems root={{ defaultValue: ['first'] }} first="first" second="second" />);

        expect(screen.queryByText(PANEL_CONTENT_1)).not.toBe(null);
        expect(screen.queryByText(PANEL_CONTENT_1)).toBeVisible();
        expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');

        expect(screen.queryByText(PANEL_CONTENT_2)).toBe(null);
      });
    });
  });

  describe('controlled', () => {
    it('open state', () => {
      const [value, setValue] = createSignal<number[]>([]);
      render(() => (
        <Accordion.Root value={value()}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const trigger = screen.getByRole('button');

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);

      setValue([0]);
      flush();

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(trigger).toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT_1)).not.toBe(null);
      expect(screen.queryByText(PANEL_CONTENT_1)).toBeVisible();
      expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');

      setValue([]);
      flush();

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
    });

    describe('prop: value', () => {
      it('custom item value', () => {
        render(() => <TwoItems root={{ value: ['one'] }} first="one" second="second" />);

        expect(screen.queryByText(PANEL_CONTENT_1)).not.toBe(null);
        expect(screen.queryByText(PANEL_CONTENT_1)).toBeVisible();
        expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');

        expect(screen.queryByText(PANEL_CONTENT_2)).toBe(null);
      });
    });
  });

  describe('prop: disabled', () => {
    it('can disable the whole accordion', () => {
      render(() => (
        <Accordion.Root defaultValue={[0]} disabled>
          <Accordion.Item data-testid="item1" value={0}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item data-testid="item2" value={1}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 2</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_2}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const item1 = screen.getByTestId('item1');
      const panel1 = screen.queryByText(PANEL_CONTENT_1);
      const [header1, header2] = screen.getAllByRole('heading');
      const [trigger1, trigger2] = screen.getAllByRole('button');
      const item2 = screen.getByTestId('item2');

      [item1, header1, trigger1, panel1, item2, header2, trigger2].forEach((element) => {
        expect(element).toHaveAttribute('data-disabled');
      });
    });

    it('can disable one accordion item', () => {
      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item data-testid="item1" value={0} disabled>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item data-testid="item2" value={1}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 2</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_2}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const item1 = screen.getByTestId('item1');
      const panel1 = screen.queryByText(PANEL_CONTENT_1);
      const [header1, header2] = screen.getAllByRole('heading');
      const [trigger1, trigger2] = screen.getAllByRole('button');
      const item2 = screen.getByTestId('item2');

      [item1, header1, trigger1, panel1].forEach((element) => {
        expect(element).toHaveAttribute('data-disabled');
      });
      [item2, header2, trigger2].forEach((element) => {
        expect(element).not.toHaveAttribute('data-disabled');
      });
    });

    it.each(['root', 'item'] as const)(
      'does not toggle or fire callbacks when the %s is disabled',
      (disabledPart) => {
        const onValueChange = vi.fn();
        const onOpenChange = vi.fn();

        render(() => (
          <Accordion.Root disabled={disabledPart === 'root'} onValueChange={onValueChange}>
            <Accordion.Item
              value={0}
              disabled={disabledPart === 'item'}
              onOpenChange={onOpenChange}
            >
              <Accordion.Header>
                <Accordion.Trigger disabled={false}>Trigger 1</Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
            </Accordion.Item>
            <Accordion.Item value={1} onOpenChange={onOpenChange}>
              <Accordion.Header>
                <Accordion.Trigger disabled={false}>Trigger 2</Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel>{PANEL_CONTENT_2}</Accordion.Panel>
            </Accordion.Item>
          </Accordion.Root>
        ));

        const [trigger1] = screen.getAllByRole('button');

        click(trigger1);
        trigger1.focus();
        press(trigger1, ' ');
        press(trigger1, 'Enter');

        expect(trigger1).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
        expect(onValueChange.mock.calls.length).toBe(0);
        expect(onOpenChange.mock.calls.length).toBe(0);
      },
    );
  });

  it('allows onMouseUp to call preventBaseUIHandler on the trigger', () => {
    render(() => (
      <Accordion.Root>
        <Accordion.Item value={0}>
          <Accordion.Header>
            <Accordion.Trigger onMouseUp={(event) => event.preventBaseUIHandler()}>
              Trigger 1
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger 1' });

    expect(() => fireEvent.mouseUp(trigger)).not.toThrow();
  });

  describe('keyboard interactions', () => {
    it.each(['Enter', ' '])(
      'key: %j toggles the Accordion open state with non-interactive triggers',
      (key) => {
        render(() => (
          <Accordion.Root>
            <Accordion.Item>
              <Accordion.Header>
                <Accordion.Trigger nativeButton={false} render={(props) => <span {...props} />}>
                  Trigger 1
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
            </Accordion.Item>
          </Accordion.Root>
        ));

        const trigger = screen.getByRole('button');

        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);

        trigger.focus();
        expect(trigger).toHaveFocus();
        press(trigger, key);

        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        expect(trigger).toHaveAttribute('data-panel-open');
        expect(screen.queryByText(PANEL_CONTENT_1)).toBeVisible();
        expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');

        press(trigger, key);

        expect(trigger).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      },
    );
  });

  describe('keyboard activation timing', () => {
    it('opens and closes on Space keyup when rendering non-interactive triggers', () => {
      const onOpenChange = vi.fn();

      render(() => (
        <Accordion.Root>
          <Accordion.Item onOpenChange={onOpenChange}>
            <Accordion.Header>
              <Accordion.Trigger nativeButton={false} render={(props) => <span {...props} />}>
                Trigger 1
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const trigger = screen.getByRole('button');
      trigger.focus();

      fireEvent.keyDown(trigger, { key: ' ' });
      flush();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).not.toBeInTheDocument();
      expect(onOpenChange).not.toHaveBeenCalled();

      fireEvent.keyUp(trigger, { key: ' ' });
      flush();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText(PANEL_CONTENT_1)).toBeInTheDocument();
      expect(onOpenChange).toHaveBeenCalledTimes(1);
      expect(onOpenChange).toHaveBeenLastCalledWith(true, expect.anything());

      fireEvent.keyDown(trigger, { key: ' ' });
      flush();
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(onOpenChange).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(trigger, { key: ' ' });
      flush();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).not.toBeInTheDocument();
      expect(onOpenChange).toHaveBeenCalledTimes(2);
      expect(onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());
    });
  });

  describe('BaseUIChangeEventDetails', () => {
    const cancelOpening: Accordion.Item.Props['onOpenChange'] = (nextOpen, eventDetails) => {
      if (nextOpen) {
        eventDetails.cancel();
      }
    };

    it('onOpenChange cancel() prevents opening while uncontrolled', () => {
      const onValueChange = vi.fn();
      render(() => (
        <OneItem root={{ onValueChange }} item={{ onOpenChange: cancelOpening }} />
      ));

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(onValueChange.mock.calls.length).toBe(0);
    });

    it('onValueChange cancel() prevents opening while uncontrolled', () => {
      const onValueChange = vi.fn((_value, eventDetails) => {
        eventDetails.cancel();
      });
      render(() => <OneItem root={{ onValueChange }} />);

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(onValueChange.mock.calls.length).toBe(1);
    });

    it('onValueChange cancel() prevents closing while uncontrolled', () => {
      const onValueChange = vi.fn((_value, eventDetails) => {
        eventDetails.cancel();
      });
      render(() => <OneItem root={{ defaultValue: [0], onValueChange }} />);

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');
      expect(onValueChange).toHaveBeenCalledOnce();
      expect(onValueChange.mock.lastCall?.[0]).toEqual([]);
    });

    it('onOpenChange cancel() prevents onValueChange while controlled', () => {
      const onValueChange = vi.fn();
      render(() => (
        <OneItem root={{ value: [], onValueChange }} item={{ onOpenChange: cancelOpening }} />
      ));

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(onValueChange.mock.calls.length).toBe(0);
    });

    it('onValueChange cancel() prevents opening while controlled', () => {
      const onValueChange = vi.fn();

      function App() {
        const [value, setValue] = createSignal<number[]>([]);

        return (
          <Accordion.Root
            value={value()}
            onValueChange={(nextValue, eventDetails) => {
              onValueChange(nextValue, eventDetails);
              eventDetails.cancel();
              if (!eventDetails.isCanceled) {
                setValue(nextValue);
              }
            }}
          >
            <Accordion.Item value={0}>
              <Accordion.Header>
                <Accordion.Trigger>Trigger 1</Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel>{PANEL_CONTENT_1}</Accordion.Panel>
            </Accordion.Item>
          </Accordion.Root>
        );
      }

      render(() => <App />);

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(onValueChange.mock.calls.length).toBe(1);
    });

    it('onValueChange cancel() prevents opening while multiple', () => {
      const onValueChange = vi.fn((_value, eventDetails) => {
        eventDetails.cancel();
      });
      render(() => <OneItem root={{ multiple: true, onValueChange }} />);

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(onValueChange.mock.calls.length).toBe(1);
    });

    it('onValueChange cancel() prevents closing while multiple', () => {
      const onValueChange = vi.fn((_value, eventDetails) => {
        eventDetails.cancel();
      });
      render(() => <OneItem root={{ defaultValue: [0], multiple: true, onValueChange }} />);

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByText(PANEL_CONTENT_1)).not.toBe(null);
      expect(onValueChange.mock.calls.length).toBe(1);
    });

    it('keeps an array item value intact while multiple', () => {
      const itemValue = ['section', 'details'];
      const onValueChange = vi.fn();
      render(() => <OneItem root={{ multiple: true, onValueChange }} item={{ value: itemValue }} />);

      const trigger = screen.getByRole('button');
      click(trigger);

      expect(onValueChange.mock.calls[0][0]).toEqual([itemValue]);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.queryByText(PANEL_CONTENT_1)).not.toBe(null);
    });
  });

  describe('prop: multiple', () => {
    it('multiple items can be open when `multiple = true`', () => {
      render(() => <TwoItems root={{ multiple: true }} />);

      const [trigger1, trigger2] = screen.getAllByRole('button');

      expect(trigger1).not.toHaveAttribute('data-panel-open');
      expect(trigger2).not.toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(screen.queryByText(PANEL_CONTENT_2)).toBe(null);

      click(trigger1);
      click(trigger2);

      expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');
      expect(screen.queryByText(PANEL_CONTENT_2)).toHaveAttribute('data-open');
      expect(trigger1).toHaveAttribute('data-panel-open');
      expect(trigger2).toHaveAttribute('data-panel-open');

      click(trigger1);

      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(screen.getByText(PANEL_CONTENT_2)).toHaveAttribute('data-open');
      expect(trigger1).not.toHaveAttribute('data-panel-open');
      expect(trigger2).toHaveAttribute('data-panel-open');
    });

    it('when false only one item can be open', () => {
      render(() => <TwoItems root={{ multiple: false }} />);

      const [trigger1, trigger2] = screen.getAllByRole('button');

      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(screen.queryByText(PANEL_CONTENT_2)).toBe(null);
      expect(trigger1).not.toHaveAttribute('data-panel-open');
      expect(trigger2).not.toHaveAttribute('data-panel-open');

      click(trigger1);

      expect(screen.queryByText(PANEL_CONTENT_1)).toHaveAttribute('data-open');
      expect(trigger1).toHaveAttribute('data-panel-open');

      click(trigger2);

      expect(screen.queryByText(PANEL_CONTENT_2)).toHaveAttribute('data-open');
      expect(trigger2).toHaveAttribute('data-panel-open');
      expect(screen.queryByText(PANEL_CONTENT_1)).toBe(null);
      expect(trigger1).not.toHaveAttribute('data-panel-open');
    });
  });

  // Solid: not an upstream case. `orientation` and `loopFocus` are deprecated no-ops for focus
  // (roving focus was removed upstream); check that they only reach the state.
  describe('prop: orientation / loopFocus (deprecated)', () => {
    it('reflects the orientation without moving focus on arrow keys', () => {
      render(() => (
        <TwoItems root={{ 'data-testid': 'root', orientation: 'horizontal', loopFocus: false } as any} />
      ));

      expect(screen.getByTestId('root')).toHaveAttribute('data-orientation', 'horizontal');
      const [trigger1] = screen.getAllByRole('button');
      expect(trigger1).toHaveAttribute('data-orientation', 'horizontal');

      trigger1.focus();
      fireEvent.keyDown(trigger1, { key: 'ArrowRight' });
      flush();
      expect(trigger1).toHaveFocus();
    });
  });

  describe('prop: onValueChange', () => {
    it('default item value', () => {
      const onValueChange = vi.fn();

      render(() => (
        <Accordion.Root onValueChange={onValueChange} multiple>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger 1</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>1</Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value={1}>
            <Accordion.Header>
              <Accordion.Trigger nativeButton={false} render={(props) => <span {...props} />}>
                Trigger 2
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>2</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const [trigger1, trigger2] = screen.getAllByRole('button');

      expect(onValueChange.mock.calls.length).toBe(0);

      click(trigger1);

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.lastCall?.[0]).toEqual([0]);
      expect(onValueChange.mock.lastCall?.[1].reason).toBe(REASONS.triggerPress);
      expect(onValueChange.mock.lastCall?.[1].event.type).not.toBe('base-ui');

      // Solid: a non-native trigger, since jsdom does not turn a key on a native button into a
      // click.
      trigger2.focus();
      press(trigger2, ' ');

      expect(onValueChange.mock.calls.length).toBe(2);
      expect(onValueChange.mock.lastCall?.[0]).toEqual([0, 1]);
      expect(onValueChange.mock.lastCall?.[1].reason).toBe(REASONS.triggerPress);
      expect(onValueChange.mock.lastCall?.[1].event.type).not.toBe('base-ui');
    });

    it('custom item value', () => {
      const onValueChange = vi.fn();
      render(() => <TwoItems root={{ onValueChange, multiple: true }} first="one" second="two" />);

      const [trigger1, trigger2] = screen.getAllByRole('button');

      click(trigger2);

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.calls[0][0]).toEqual(['two']);

      click(trigger1);

      expect(onValueChange.mock.calls.length).toBe(2);
      expect(onValueChange.mock.calls[1][0]).toEqual(['two', 'one']);
    });

    it('`multiple` is false', () => {
      const onValueChange = vi.fn();
      render(() => <TwoItems root={{ onValueChange, multiple: false }} first="one" second="two" />);

      const [trigger1, trigger2] = screen.getAllByRole('button');

      click(trigger1);

      expect(onValueChange.mock.calls.length).toBe(1);
      expect(onValueChange.mock.calls[0][0]).toEqual(['one']);

      click(trigger2);

      expect(onValueChange.mock.calls.length).toBe(2);
      expect(onValueChange.mock.calls[1][0]).toEqual(['two']);
    });
  });
});
