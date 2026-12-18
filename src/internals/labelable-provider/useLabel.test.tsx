// Port of packages/react/src/internals/labelable-provider/useLabel.test.tsx (rewritten for Solid rendering).
// The upstream suite drives Select/Combobox/Field (ported separately); these tests cover the same
// hook behaviours directly, plus the provider, `useLabelableId` and `useAriaLabelledBy`.
import { describe, expect, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { render, screen, fireEvent, flush } from 'test-utils';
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
