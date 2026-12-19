// Port of packages/react/src/fieldset/legend/FieldsetLegend.test.tsx
// Dropped:
// - React SSR/hydration (`renderToString`, `skipIf(isJSDOM)` upstream): 'does not set
//   `aria-labelledby` during SSR when legend is absent', 'sets `aria-labelledby` after hydration
//   without a custom legend id'.
// - 'does not reference a missing id when the render element removes it': it removes the id through
//   a React element `render` prop (`render={<div id={undefined} />}`), whose props Solid has no
//   counterpart for (PORTING.md: resolvers that read `render.props` reduce to the component's own
//   props).
// 'labels the fieldset with the id of the render element' passes the id on the part and renders it
// through a `render` function.
import { expect, vi, describe, it } from 'vitest';
import { createSignal, Show } from 'solid-js';
import { render, screen, fireEvent } from 'test-utils';
import { Fieldset } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Fieldset.Legend />', () => {
  describeConformance((props) => <Fieldset.Legend {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Fieldset.Root>{node()}</Fieldset.Root>);
    },
  }));

  it('should set aria-labelledby on the fieldset automatically', () => {
    render(() => (
      <Fieldset.Root>
        <Fieldset.Legend data-testid="legend">Legend</Fieldset.Legend>
      </Fieldset.Root>
    ));

    expect(screen.getByRole('group')).toHaveAttribute(
      'aria-labelledby',
      screen.getByTestId('legend').id,
    );
  });

  it('should set aria-labelledby on the fieldset with custom id', () => {
    render(() => (
      <Fieldset.Root>
        <Fieldset.Legend id="legend-id" />
      </Fieldset.Root>
    ));

    expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby', 'legend-id');
  });

  it('reflects the disabled state', () => {
    render(() => (
      <Fieldset.Root disabled>
        <Fieldset.Legend data-testid="legend">Legend</Fieldset.Legend>
      </Fieldset.Root>
    ));

    expect(screen.getByTestId('legend')).toHaveAttribute('data-disabled');
  });

  it('updates and clears the legend association', () => {
    function App() {
      const [legendId, setLegendId] = createSignal('legend-a');
      const [showLegend, setShowLegend] = createSignal(true);

      return (
        <>
          <Fieldset.Root>
            {/* Solid: `<Show>`, because a lone conditional child of a Base UI part is read once
                (`mergeProps` resolves `children` untracked). */}
            <Show when={showLegend()}>
              <Fieldset.Legend id={legendId()}>Legend</Fieldset.Legend>
            </Show>
          </Fieldset.Root>
          <button type="button" onClick={() => setLegendId('legend-b')}>
            Change id
          </button>
          <button type="button" onClick={() => setShowLegend(false)}>
            Remove legend
          </button>
        </>
      );
    }

    render(() => <App />);

    expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby', 'legend-a');
    fireEvent.click(screen.getByRole('button', { name: 'Change id' }));
    expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby', 'legend-b');
    fireEvent.click(screen.getByRole('button', { name: 'Remove legend' }));
    expect(screen.getByRole('group')).not.toHaveAttribute('aria-labelledby');
  });

  it('throws a descriptive error when rendered outside <Fieldset.Root>', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Fieldset.Legend />)).toThrow(
        'FieldsetRootContext is missing. Fieldset parts must be placed within <Fieldset.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describe('prop: render', () => {
    it('labels the fieldset with the id of the render element', () => {
      render(() => (
        <Fieldset.Root>
          <Fieldset.Legend id="custom" render={(props) => <div {...props} />}>
            Legend
          </Fieldset.Legend>
        </Fieldset.Root>
      ));

      expect(screen.getByText('Legend')).toHaveAttribute('id', 'custom');
      expect(screen.getByRole('group')).toHaveAttribute('aria-labelledby', 'custom');
    });
  });
});
