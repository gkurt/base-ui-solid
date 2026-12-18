// Port of packages/react/src/direction-provider/DirectionProvider.test.tsx (rewritten for Solid rendering).
import { expect, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, flush } from 'test-utils';
import { DirectionProvider, useDirection } from '.';
import type { TextDirection } from '.';

function DirectionProbe() {
  const direction = useDirection();
  return <span data-testid="direction">{direction()}</span>;
}

describe('<DirectionProvider />', () => {
  it('defaults useDirection to ltr outside a provider', () => {
    render(() => <DirectionProbe />);

    expect(screen.getByTestId('direction')).toHaveTextContent('ltr');
  });

  it('provides the configured direction to descendants', () => {
    const [direction, setDirection] = createSignal<TextDirection | undefined>('rtl');
    render(() => (
      <DirectionProvider direction={direction()}>
        <DirectionProbe />
      </DirectionProvider>
    ));

    expect(screen.getByTestId('direction')).toHaveTextContent('rtl');

    setDirection('ltr');
    flush();

    expect(screen.getByTestId('direction')).toHaveTextContent('ltr');
  });
});
