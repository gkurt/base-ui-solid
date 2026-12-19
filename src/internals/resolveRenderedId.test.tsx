// Port of packages/react/src/internals/resolveRenderedId.test.tsx
// Solid: `render` is a tag name or a function, never an element. 'publishes the id that lands on
// the rendered element' and 'publishes an empty string for an explicitly empty id' set the id on
// the component (upstream: on a render element).
// Dropped (React elements in `render`, which have no Solid counterpart):
// - "prefers a render element's own id", 'treats an undefined id on a render element as no id',
//   'ignores a render element that does not set an id'.
// - "reads a server-created render element's id": React Server Components (`react.lazy` element).
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { render, flush } from 'test-utils';
import { resolveRenderedId, useRenderedId } from './resolveRenderedId';

describe('resolveRenderedId', () => {
  it('falls back to the generated id when nothing else is given', () => {
    expect(resolveRenderedId({}, 'fallback')).toBe('fallback');
  });

  it('prefers an explicit id prop', () => {
    expect(resolveRenderedId({ id: 'explicit' }, 'fallback')).toBe('explicit');
  });

  it('treats an explicitly empty id prop as no id', () => {
    expect(resolveRenderedId({ id: '' }, 'fallback')).toBe('');
  });

  it('cannot see an id applied by a render function', () => {
    // Render callbacks are opaque, so they must apply the id they are handed.
    const renderFn = (props: Record<string, unknown>) => <div {...props} id="rendered" />;
    expect(resolveRenderedId({ render: renderFn }, 'fallback')).toBe('fallback');
  });
});

describe('useRenderedId', () => {
  function Test(props: {
    defaultId?: string | undefined;
    id?: string | undefined;
    onIdChange: (id: string | undefined) => void;
  }) {
    const [resolvedId, ref] = useRenderedId(
      {
        get id() {
          return props.id;
        },
      },
      () => props.defaultId,
      props.onIdChange,
    );
    return <div ref={ref} id={resolvedId() || undefined} />;
  }

  it('does not publish a generated fallback as an override', () => {
    const onIdChange = vi.fn();

    render(() => <Test defaultId="fallback" onIdChange={onIdChange} />);

    expect(onIdChange).toHaveBeenLastCalledWith(undefined);
  });

  it('publishes the id that lands on the rendered element', () => {
    const onIdChange = vi.fn();

    render(() => <Test defaultId="fallback" id="component-id" onIdChange={onIdChange} />);

    expect(onIdChange).toHaveBeenLastCalledWith('component-id');
  });

  it('publishes an empty string for an explicitly empty id', () => {
    const onIdChange = vi.fn();

    render(() => <Test defaultId="fallback" id="" onIdChange={onIdChange} />);

    expect(onIdChange).toHaveBeenLastCalledWith('');
  });

  it('clears an explicit id after it is removed', () => {
    const onIdChange = vi.fn();
    const [id, setId] = createSignal<string | undefined>('component-id');
    render(() => <Test defaultId="fallback" id={id()} onIdChange={onIdChange} />);

    expect(onIdChange).toHaveBeenLastCalledWith('component-id');

    setId(undefined);
    flush();

    expect(onIdChange).toHaveBeenLastCalledWith(undefined);
  });

  it('releases the override when the element unmounts', () => {
    const onIdChange = vi.fn();
    const [mounted, setMounted] = createSignal(true);

    render(() => (
      <Show when={mounted()}>
        <Test defaultId="fallback" id="explicit" onIdChange={onIdChange} />
      </Show>
    ));
    expect(onIdChange).toHaveBeenLastCalledWith('explicit');

    onIdChange.mockClear();
    setMounted(false);
    flush();

    expect(onIdChange).toHaveBeenLastCalledWith(undefined);
  });
});
