// Port of packages/utils/src/useId.test.tsx
// Solid: `renderToString` + `hydrate` become a client `render`, and `setProps` a signal; the id
// override is passed as an accessor to follow the changing prop.
// Dropped: 'provides an ID on server in React 18' (SSR, `React.useId`).
import { expect, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, flush } from 'test-utils';
import { useId } from './useId';

interface TestComponentProps {
  id?: string;
}

describe('useId', () => {
  it('returns the provided ID', () => {
    function TestComponent(props: TestComponentProps) {
      const id = useId(() => props.id);
      return <span data-testid="target" id={id()} />;
    }
    const [idProp, setIdProp] = createSignal('some-id');
    render(() => <TestComponent id={idProp()} />);

    expect(screen.getByTestId('target')).toHaveProperty('id', 'some-id');

    setIdProp('another-id');
    flush();

    expect(screen.getByTestId('target')).toHaveProperty('id', 'another-id');
  });

  it("generates an ID if one isn't provided", () => {
    function TestComponent(props: TestComponentProps) {
      const id = useId(() => props.id);
      return <span data-testid="target" id={id()} />;
    }
    const [idProp, setIdProp] = createSignal<string | undefined>(undefined);
    render(() => <TestComponent id={idProp()} />);

    expect(screen.getByTestId('target').id).not.toBe('');

    setIdProp('another-id');
    flush();
    expect(screen.getByTestId('target')).toHaveProperty('id', 'another-id');
  });

  it('can be suffixed', () => {
    function Widget() {
      const id = useId();
      const labelId = `${id()}-label`;

      return (
        <>
          <span data-testid="labelable" aria-labelledby={labelId} />
          <span data-testid="label" id={labelId}>
            Label
          </span>
        </>
      );
    }
    render(() => <Widget />);

    expect(screen.getByTestId('labelable')).toHaveAttribute(
      'aria-labelledby',
      screen.getByTestId('label').id,
    );
  });

  it('can be used in in IDREF attributes', () => {
    function Widget() {
      const labelPartA = useId();
      const labelPartB = useId();

      return (
        <>
          <span data-testid="labelable" aria-labelledby={`${labelPartA()} ${labelPartB()}`} />
          <span data-testid="labelA" id={labelPartA()}>
            A
          </span>
          <span data-testid="labelB" id={labelPartB()}>
            B
          </span>
        </>
      );
    }
    render(() => <Widget />);

    expect(screen.getByTestId('labelable')).toHaveAttribute(
      'aria-labelledby',
      `${screen.getByTestId('labelA').id} ${screen.getByTestId('labelB').id}`,
    );
  });

  it('can be prefixed', () => {
    const PREFIX = 'base-ui';
    function Widget() {
      const id = useId(undefined, PREFIX);

      return (
        <>
          <span data-testid="labelable" aria-labelledby={id()} />
          <span data-testid="label" id={id()}>
            Label
          </span>
        </>
      );
    }
    render(() => <Widget />);

    expect(screen.getByTestId('label').id.slice(0, 8)).toBe(`${PREFIX}-`);
    expect(screen.getByTestId('labelable')).toHaveAttribute(
      'aria-labelledby',
      screen.getByTestId('label').id,
    );
  });
});
