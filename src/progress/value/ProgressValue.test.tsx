// Port of packages/react/src/progress/value/ProgressValue.test.tsx
// The server-side rendering cases render ProgressValue.fixtures.tsx on the server; Suspense is Solid's
// `Loading`.
import { expect, vi, describe, it } from 'vitest';
import { render, screen, renderToString, mockRuntimeLocale, waitFor } from 'test-utils';
import { FormattedProgressValue } from './ProgressValue.fixtures';
import { Progress } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Progress.Value />', () => {
  describeConformance((props) => <Progress.Value {...props} />, () => ({
    render: (node) => {
      return render(() => <Progress.Root value={40}>{node()}</Progress.Root>);
    },
    refInstanceof: window.HTMLSpanElement,
  }));

  describe('prop: children', () => {
    it('renders the value when children is not provided', () => {
      render(() => (
        <Progress.Root value={30}>
          <Progress.Value data-testid="value" />
        </Progress.Root>
      ));

      const value = screen.getByTestId('value');
      expect(value.textContent).toBe((0.3).toLocaleString(undefined, { style: 'percent' }));
    });

    it('renders a formatted value when a format is provided', () => {
      const format: Intl.NumberFormatOptions = {
        style: 'currency',
        currency: 'USD',
      };
      function formatValue(v: number) {
        return new Intl.NumberFormat(undefined, format).format(v);
      }

      render(() => (
        <Progress.Root value={30} format={format}>
          <Progress.Value data-testid="value" />
        </Progress.Root>
      ));

      const value = screen.getByTestId('value');
      expect(value.textContent).toBe(formatValue(30));
    });

    describe('it accepts a render function', () => {
      it('numerical value', () => {
        const renderSpy = vi.fn();
        const format: Intl.NumberFormatOptions = {
          style: 'currency',
          currency: 'USD',
        };
        function formatValue(v: number) {
          return new Intl.NumberFormat(undefined, format).format(v);
        }
        render(() => (
          <Progress.Root value={30} format={format}>
            <Progress.Value data-testid="value">{renderSpy}</Progress.Value>
          </Progress.Root>
        ));
        expect(renderSpy.mock.lastCall?.[0]).toEqual(formatValue(30));
        expect(renderSpy.mock.lastCall?.[1]).toEqual(30);
      });

      it.each([null, Number.NaN])('indeterminate value %s', (value) => {
        const renderSpy = vi.fn();
        const format: Intl.NumberFormatOptions = {
          style: 'currency',
          currency: 'USD',
        };
        render(() => (
          <Progress.Root value={value} format={format}>
            <Progress.Value data-testid="value">{renderSpy}</Progress.Value>
          </Progress.Root>
        ));
        expect(renderSpy.mock.lastCall?.[0]).toEqual('indeterminate');
        expect(renderSpy.mock.lastCall?.[1]).toEqual(value);
      });
    });
  });

  describe('server-side rendering', () => {
    it.each([
      { name: 'directly inside Root', suspense: false },
      { name: 'inside a Suspense boundary', suspense: true },
    ])('hydrates $name without a mismatch, then uses the runtime locale', async ({ suspense }) => {
      const format = { maximumFractionDigits: 1 };
      mockRuntimeLocale('de-DE');

      const { hydrate, warnings } = await renderToString(FormattedProgressValue, { suspense });
      expect(warnings).toEqual([]);
      const value = screen.getByTestId('value');
      expect(value.textContent).toBe((1234.5).toLocaleString('en-US', format));

      hydrate();
      // A mismatch would discard the server markup and render new nodes.
      expect(screen.getByTestId('value')).toBe(value);
      await waitFor(() => {
        expect(value.textContent).toBe((1234.5).toLocaleString('de-DE', format));
      });
    });
  });
});
