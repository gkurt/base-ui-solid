// Port of packages/react/src/internals/labelable-provider/useLabel.test.tsx
// Solid: `ReactDOM.createPortal` is `<Portal mount>`; `render={<div />}` is `render="div"`.
// Solid-only cases (marked below): the hook driven directly through `LabelableProvider`, plus the
// provider, `useLabelableId` and `useAriaLabelledBy`.
import { describe, expect, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { Portal } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { render, screen, fireEvent, flush, within } from 'test-utils';
import { Select } from '../../select';
import { Combobox } from '../../combobox';
import { Field } from '../../field';
import { useLabel } from './useLabel';
import { LabelableProvider } from './LabelableProvider';
import { useLabelableContext } from './LabelableContext';
import { useLabelableId } from './useLabelableId';
import { useAriaLabelledBy } from './useAriaLabelledBy';

function Label(props: { native?: boolean; children?: any }) {
  const labelProps = useLabel({ native: props.native });
  return props.native ? (
    <label {...labelProps}>{props.children}</label>
  ) : (
    <div {...labelProps}>{props.children}</div>
  );
}

function Control(props: { id?: string; enabled?: boolean }) {
  const id = useLabelableId({
    get id() {
      return props.id;
    },
    get enabled() {
      return props.enabled;
    },
  });
  const context = useLabelableContext();
  const describedBy = context.getDescriptionProps({});
  return (
    <input
      id={id()}
      aria-labelledby={context.labelId}
      aria-describedby={describedBy['aria-describedby']}
    />
  );
}

describe('useLabel', () => {
  describe.each(['Select.Label', 'Combobox.Label', 'Field.Label'])('%s', (labelType) => {
    function TestControl() {
      if (labelType === 'Combobox.Label') {
        return (
          <Field.Root name="country">
            <Combobox.Root>
              <Combobox.Label>Country</Combobox.Label>
              <Combobox.Trigger id="country">Choose a country</Combobox.Trigger>
              <Combobox.Portal>
                <Combobox.Positioner>
                  <Combobox.Popup>
                    <Combobox.Input aria-label="Search countries" />
                    <Combobox.List>
                      <Combobox.Item value="fr">France</Combobox.Item>
                    </Combobox.List>
                  </Combobox.Popup>
                </Combobox.Positioner>
              </Combobox.Portal>
            </Combobox.Root>
          </Field.Root>
        );
      }

      return (
        <Field.Root name="country">
          {labelType === 'Field.Label' && (
            <Field.Label nativeLabel={false} render="div">
              Country
            </Field.Label>
          )}
          <Select.Root>
            {labelType === 'Select.Label' && <Select.Label>Country</Select.Label>}
            <Select.Trigger id="country">Choose a country</Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.List>
                    <Select.Item value="fr">
                      <Select.ItemText>France</Select.ItemText>
                    </Select.Item>
                  </Select.List>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </Field.Root>
      );
    }

    it('focuses the trigger without opening the popup in the document', async () => {
      const user = userEvent.setup();
      render(() => <TestControl />);
      const trigger = screen.getByRole('combobox', { name: 'Country' });

      await user.click(screen.getByText('Country'));
      flush();

      expect(trigger).toHaveFocus();
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it.each([false, true])(
      'focuses the trigger in its shadow root without opening the popup (outer matching ID: %s)',
      async (outerMatchingId) => {
        const host = document.createElement('div');
        const shadowRoot = host.attachShadow({ mode: 'open' });
        const container = document.createElement('div');
        shadowRoot.appendChild(container);
        document.body.appendChild(host);

        try {
          const user = userEvent.setup();
          const { unmount } = render(() => (
            <>
              {outerMatchingId && <input id="country" aria-label="Unrelated control" />}
              <Portal mount={container}>
                <TestControl />
              </Portal>
            </>
          ));

          try {
            const trigger = within(container).getByRole('combobox', { name: 'Country' });

            await user.click(within(container).getByText('Country'));
            flush();

            expect(shadowRoot.activeElement).toBe(trigger);
            expect(document.activeElement).toBe(host);
            expect(trigger).toHaveAttribute('aria-expanded', 'false');
          } finally {
            unmount();
          }
        } finally {
          host.remove();
        }
      },
    );
  });

  it('preserves native label activation inside a shadow root', async () => {
    const host = document.createElement('div');
    const shadowRoot = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadowRoot.appendChild(container);
    document.body.appendChild(host);

    try {
      const user = userEvent.setup();
      const { unmount } = render(
        () => (
          <Field.Root>
            <Field.Label>Name</Field.Label>
            <Field.Control />
          </Field.Root>
        ),
        { container },
      );

      try {
        const control = within(container).getByRole('textbox', { name: 'Name' });

        await user.click(within(container).getByText('Name'));
        flush();

        expect(shadowRoot.activeElement).toBe(control);
      } finally {
        unmount();
      }
    } finally {
      host.remove();
    }
  });

  it('focuses a control in the light DOM from a label in a shadow root', async () => {
    const host = document.createElement('div');
    const shadowRoot = host.attachShadow({ mode: 'open' });
    const container = document.createElement('div');
    shadowRoot.appendChild(container);
    document.body.appendChild(host);

    try {
      const user = userEvent.setup();
      const { unmount } = render(() => (
        <Combobox.Root>
          <Portal mount={container}>
            <Combobox.Label>Country</Combobox.Label>
          </Portal>
          <Combobox.Trigger id="country">Choose a country</Combobox.Trigger>
        </Combobox.Root>
      ));

      try {
        await user.click(within(container).getByText('Country'));
        flush();

        expect(screen.getByRole('combobox')).toHaveFocus();
      } finally {
        unmount();
      }
    } finally {
      host.remove();
    }
  });

  it('focuses a control in an ancestor shadow root from a label in a nested shadow root', async () => {
    const outerHost = document.createElement('div');
    const outerShadowRoot = outerHost.attachShadow({ mode: 'open' });
    const outerContainer = document.createElement('div');
    const innerHost = document.createElement('div');
    const innerContainer = document.createElement('div');
    innerHost.attachShadow({ mode: 'open' }).appendChild(innerContainer);
    outerShadowRoot.append(outerContainer, innerHost);
    document.body.appendChild(outerHost);

    try {
      const user = userEvent.setup();
      const { unmount } = render(() => (
        <Combobox.Root>
          <Portal mount={innerContainer}>
            <Combobox.Label>Country</Combobox.Label>
          </Portal>
          <Portal mount={outerContainer}>
            <Combobox.Trigger id="country">Choose a country</Combobox.Trigger>
          </Portal>
        </Combobox.Root>
      ));

      try {
        await user.click(within(innerContainer).getByText('Country'));
        flush();

        expect(outerShadowRoot.activeElement).toBe(within(outerContainer).getByRole('combobox'));
      } finally {
        unmount();
      }
    } finally {
      outerHost.remove();
    }
  });

  it('does not throw when a label is clicked in a detached React root', async () => {
    const container = document.createElement('div');

    const { unmount } = render(
      () => (
        <Field.Root>
          <Field.Label nativeLabel={false} render="div">
            Country
          </Field.Label>
          <Select.Root>
            <Select.Trigger id="country">Choose a country</Select.Trigger>
          </Select.Root>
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
      within(container).getByText('Country').click();
      flush();

      expect(errors).toHaveLength(0);
    } finally {
      window.removeEventListener('error', handleError);
      unmount();
    }
  });

  it('does not focus the control when a composed click originates inside a nested button', () => {
    function Test() {
      const labelProps = useLabel({ fallbackControlId: 'control' });
      const hostRef = (host: HTMLSpanElement) => {
        if (host && !host.shadowRoot) {
          const target = document.createElement('span');
          target.dataset.testid = 'shadow-target';
          host.attachShadow({ mode: 'open' }).appendChild(target);
        }
      };

      return (
        <>
          <div {...labelProps}>
            Label
            <button type="button">
              Action
              <span ref={hostRef} />
            </button>
          </div>
          <input id="control" />
        </>
      );
    }

    render(() => <Test />);

    const button = screen.getByRole('button');
    const target = button.querySelector('span')?.shadowRoot?.querySelector('span');
    const control = screen.getByRole('textbox');

    expect(target).not.toBeNull();

    target?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    flush();

    expect(control).not.toHaveFocus();
  });

  // Solid-only: the hook driven directly through `LabelableProvider`.
  it('focuses the control when a non-native label is clicked', () => {
    render(() => (
      <LabelableProvider>
        <Label>Name</Label>
        <Control />
      </LabelableProvider>
    ));
    const control = screen.getByRole('textbox');
    fireEvent.click(screen.getByText('Name'));
    expect(control).toHaveFocus();
  });

  it('labels the control through the provider', () => {
    render(() => (
      <LabelableProvider>
        <Label>Name</Label>
        <Control />
      </LabelableProvider>
    ));
    const label = screen.getByText('Name');
    expect(label.id).not.toBe('');
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-labelledby', label.id);
  });

  it('points a native label at the control id', () => {
    render(() => (
      <LabelableProvider>
        <Label native>Name</Label>
        <Control id="custom-id" />
      </LabelableProvider>
    ));
    expect(screen.getByRole('textbox')).toHaveAttribute('id', 'custom-id');
    expect(screen.getByText('Name')).toHaveAttribute('for', 'custom-id');
    expect(screen.getByRole('textbox', { name: 'Name' })).not.toBeNull();
  });

  it('follows a changing control id', () => {
    const [id, setId] = createSignal<string | undefined>('first');
    render(() => (
      <LabelableProvider>
        <Label native>Name</Label>
        <Control id={id()} />
      </LabelableProvider>
    ));
    expect(screen.getByText('Name')).toHaveAttribute('for', 'first');
    setId('second');
    flush();
    expect(screen.getByRole('textbox')).toHaveAttribute('id', 'second');
    expect(screen.getByText('Name')).toHaveAttribute('for', 'second');
  });

  it('falls back to the generated id when the explicit control unmounts', () => {
    const [show, setShow] = createSignal(true);
    render(() => (
      <LabelableProvider>
        <Label native>Name</Label>
        <Show when={show()} fallback={<Control />}>
          <Control id="explicit" />
        </Show>
      </LabelableProvider>
    ));
    expect(screen.getByText('Name')).toHaveAttribute('for', 'explicit');
    setShow(false);
    flush();
    const control = screen.getByRole('textbox');
    expect(control.id).not.toBe('explicit');
    expect(screen.getByText('Name')).toHaveAttribute('for', control.id);
  });

});

describe('LabelableProvider', () => {
  it('merges message ids into aria-describedby', () => {
    function Message(props: { id: string }) {
      const { setMessageIds } = useLabelableContext();
      setMessageIds((prev) => [...prev, props.id]);
      return <span id={props.id} />;
    }
    render(() => (
      <LabelableProvider>
        <Message id="description" />
        <Control />
      </LabelableProvider>
    ));
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-describedby', 'description');
  });
});

describe('useAriaLabelledBy', () => {
  it('falls back to a wrapping native label', () => {
    function Span() {
      const ref = { current: null as HTMLElement | null };
      const labelledBy = useAriaLabelledBy(
        () => undefined,
        () => undefined,
        ref,
      );
      return (
        <span
          ref={(el) => {
            ref.current = el;
          }}
          role="checkbox"
          aria-checked="false"
          aria-labelledby={labelledBy()}
        />
      );
    }
    render(() => (
      <label>
        Accept
        <Span />
      </label>
    ));
    const label = screen.getByText('Accept');
    expect(label.id).not.toBe('');
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-labelledby', label.id);
  });

  it('prefers an explicit aria-labelledby and skips the fallback for a non-blank aria-label', () => {
    const [explicit, setExplicit] = createSignal<string | undefined>('explicit');
    let result!: () => string | undefined;
    function Span() {
      const ref = { current: null as HTMLElement | null };
      result = useAriaLabelledBy(explicit, () => 'label-id', ref, () => true, undefined, () =>
        explicit() ? undefined : 'Name',
      );
      return <span ref={(el) => (ref.current = el)} />;
    }
    render(() => <Span />);
    expect(result()).toBe('explicit');
    setExplicit(undefined);
    flush();
    expect(result()).toBe(undefined);
  });
});
