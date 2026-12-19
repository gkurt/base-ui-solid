// Port of packages/react/src/select/group-label/SelectGroupLabel.test.tsx
// 'replaces and unregisters its label in Strict Mode' runs without `React.StrictMode` (Solid has
// none); the keyed remount becomes `<Show keyed>`.
// Dropped: the `prop: render`
// cases ('labels the group with the id of the render element', 'does not reference a missing id
// when the render element removes it'): a Solid `render` is a tag name or an opaque callback, never
// an element whose `id` prop could be read (see internals/resolveRenderedId.ts). `rerender` becomes
// signals; React `key` remounts become `<Show>` toggles.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Errored, Show } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.GroupLabel />', () => {
  describeConformance((props) => <Select.GroupLabel {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Group>{node()}</Select.Group>
        </Select.Root>
      ));
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  it('is hidden from the accessibility tree by default', () => {
    render(() => (
      <Select.Root open>
        <Select.Group>
          <Select.GroupLabel>Fruits</Select.GroupLabel>
        </Select.Group>
      </Select.Root>
    ));

    expect(screen.getByText('Fruits')).toHaveAttribute('aria-hidden', 'true');
  });

  it('allows overriding aria-hidden', () => {
    render(() => (
      <Select.Root open>
        <Select.Group>
          <Select.GroupLabel aria-hidden={undefined}>Fruits</Select.GroupLabel>
        </Select.Group>
      </Select.Root>
    ));

    expect(screen.getByText('Fruits')).not.toHaveAttribute('aria-hidden');
  });

  it('throws a descriptive error when rendered outside <Select.Group>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      // Solid: the part renders after the root mounts, so the error reaches an `<Errored>`
      // boundary instead of the `render` call.
      render(() => (
        <Errored
          fallback={(error) => (
            <span data-testid="error">{String(typeof error === 'function' ? error() : error)}</span>
          )}
        >
          <Select.Root open>
            <Select.GroupLabel />
          </Select.Root>
        </Errored>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        'SelectGroupContext is missing. SelectGroup parts must be placed within <Select.Group>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('removes the group aria-labelledby attribute when unmounted', () => {
    const [labelMounted, setLabelMounted] = signal(true);
    render(() => (
      <Select.Root open>
        <Select.Group>
          <Show when={labelMounted()}>
            <Select.GroupLabel id="group-label">Fruits</Select.GroupLabel>
          </Show>
        </Select.Group>
      </Select.Root>
    ));

    const group = screen.getByRole('group');
    expect(group).toHaveAttribute('aria-labelledby', 'group-label');

    setLabelMounted(false);
    flush();

    expect(screen.queryByText('Fruits')).toBe(null);
    expect(group).not.toHaveAttribute('aria-labelledby');
  });

  it('does not let an older label cleanup clear a newer label', () => {
    const [labels, setLabels] = signal<'old' | 'both' | 'new'>('old');
    render(() => (
      <Select.Root open>
        <Select.Group>
          <Show when={labels() !== 'new'}>
            <Select.GroupLabel id="old-label">Old</Select.GroupLabel>
          </Show>
          <Show when={labels() !== 'old'}>
            <Select.GroupLabel id="new-label">New</Select.GroupLabel>
          </Show>
        </Select.Group>
      </Select.Root>
    ));

    const group = screen.getByRole('group');
    expect(group).toHaveAttribute('aria-labelledby', 'old-label');

    setLabels('both');
    flush();
    expect(group).toHaveAttribute('aria-labelledby', 'new-label');

    setLabels('new');
    flush();
    expect(group).toHaveAttribute('aria-labelledby', 'new-label');
  });

  it('updates explicit and generated ids independently of ref churn', () => {
    // Solid: refs run once per element, so there is no ref churn to test; the id updates are kept.
    const [id, setId] = signal<string | undefined>(undefined);
    render(() => (
      <Select.Root open>
        <Select.Group>
          <Select.GroupLabel id={id()}>Fruits</Select.GroupLabel>
        </Select.Group>
      </Select.Root>
    ));

    const group = screen.getByRole('group');
    const label = screen.getByText('Fruits');
    const generatedId = label.id;
    expect(group).toHaveAttribute('aria-labelledby', generatedId);

    setId('custom-label');
    flush();
    expect(group).toHaveAttribute('aria-labelledby', 'custom-label');

    setId(undefined);
    flush();
    expect(group).toHaveAttribute('aria-labelledby', generatedId);
  });
  it('replaces and unregisters its label in Strict Mode', () => {
    const [labelId, setLabelId] = signal<string | undefined>('first-label');
    render(() => (
      <Select.Root open>
        <Select.Group>
          <Show when={labelId()} keyed>
            {(id) => (
              <Select.GroupLabel id={id}>
                {id}
              </Select.GroupLabel>
            )}
          </Show>
        </Select.Group>
      </Select.Root>
    ));

    const group = screen.getByRole('group');
    expect(group).toHaveAttribute('aria-labelledby', 'first-label');

    setLabelId('second-label');
    flush();
    expect(group).toHaveAttribute('aria-labelledby', 'second-label');

    setLabelId(undefined);
    flush();
    expect(group).not.toHaveAttribute('aria-labelledby');
  });
});
