// Port of packages/utils/src/useId.test.tsx
// Solid: `TestComponent` is in useId.fixtures.tsx, so it can be rendered on the server; the id
// override is passed as an accessor to follow the changing prop. 'provides an ID on server in
// React 18' has no React version gate here.
import { expect, describe, it } from 'vitest';
import { render, renderToString, screen } from 'test-utils';
import { TestComponent } from './useId.fixtures';
import { useId } from './useId';

interface TestComponentProps {
  id?: string;
}

describe('useId', () => {
  it('returns the provided ID', async () => {
    const { hydrate } = await renderToString(TestComponent, { id: 'some-id' });
    const { setProps } = hydrate();

    expect(screen.getByTestId('target')).toHaveProperty('id', 'some-id');

    setProps({ id: 'another-id' });

    expect(screen.getByTestId('target')).toHaveProperty('id', 'another-id');
  });

  it("generates an ID if one isn't provided", async () => {
    const { hydrate } = await renderToString(TestComponent);
    const { setProps } = hydrate();

    expect(screen.getByTestId('target').id).not.toBe('');

    setProps({ id: 'another-id' });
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

  it('provides an ID on server', async () => {
    await renderToString(TestComponent);

    expect(screen.getByTestId('target').id).not.toBe('');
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
