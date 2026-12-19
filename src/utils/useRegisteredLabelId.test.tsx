// Port of packages/react/src/utils/useRegisteredLabelId.test.tsx (rewritten for Solid rendering).
// Dropped (React elements as `render`; a Solid `render` is a tag or a function whose output id
// can't be read, see resolveRenderedId.ts): 'releases its id when the render element removes the
// id', 'does not let an older label without an id clear a newer label'.
import { expect, describe, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, screen, flush } from 'test-utils';
import { signal } from '../base-utils/signal';
import { useRegisteredLabelId } from './useRegisteredLabelId';

describe('useRegisteredLabelId', () => {
  function Label(props: {
    id: string;
    setLabelId: (action: any) => void;
    children: JSX.Element;
  }) {
    const registeredId = useRegisteredLabelId(props, props.setLabelId);
    return <span id={registeredId()}>{props.children}</span>;
  }

  it('does not let an older label cleanup clear a newer label', () => {
    const [labels, setLabels] = createSignal<'old' | 'both' | 'new'>('old');

    function Test() {
      const [labelId, setLabelId] = signal<string | undefined>();
      return (
        <>
          <div data-testid="target" aria-labelledby={labelId()} />
          <Show when={labels() !== 'new'}>
            <Label id="old-label" setLabelId={setLabelId}>
              Old
            </Label>
          </Show>
          <Show when={labels() !== 'old'}>
            <Label id="new-label" setLabelId={setLabelId}>
              New
            </Label>
          </Show>
        </>
      );
    }

    render(() => <Test />);

    const target = screen.getByTestId('target');
    expect(target).toHaveAttribute('aria-labelledby', 'old-label');

    setLabels('both');
    flush();
    expect(target).toHaveAttribute('aria-labelledby', 'new-label');

    setLabels('new');
    flush();
    expect(target).toHaveAttribute('aria-labelledby', 'new-label');
  });
});
