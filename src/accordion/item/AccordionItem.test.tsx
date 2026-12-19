// Port of packages/react/src/accordion/item/AccordionItem.test.tsx
// Solid: rendered with `test-utils`; `user.click` becomes `fireEvent.click`. The basic
// element/ref check stays alongside `describeConformance`. The upstream `skipIf(isJSDOM)` state
// case is ported: it only relies on a click.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { Accordion } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Accordion.Item />', () => {
  describeConformance((props) => <Accordion.Item {...props} />, () => ({
    render: (node) => {
      return render(() => <Accordion.Root>{node()}</Accordion.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  it('throws when rendered outside an Accordion.Root', () => {
    expect(() => render(() => <Accordion.Item />)).toThrow(
      'AccordionRootContext is missing. Accordion parts must be placed within <Accordion.Root>.',
    );
  });

  it('renders a div and forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Accordion.Root>
        <Accordion.Item data-testid="item" ref={(el) => (element = el)} />
      </Accordion.Root>
    ));
    expect(screen.getByTestId('item').tagName).toBe('DIV');
    expect(element).toBe(screen.getByTestId('item'));
  });

  describe('state', () => {
    it('does not report hidden=true after the item has started opening', () => {
      const renderSpy = vi.fn();
      render(() => (
        <Accordion.Root>
          <Accordion.Item
            data-testid="item"
            class={(state) => {
              // Solid: the render callback runs once; the `class` callback is re-run whenever
              // the state it reads changes, so it records every state the item goes through.
              renderSpy({ open: state.open, hidden: state.hidden });
              return undefined;
            }}
          >
            <Accordion.Header>
              <Accordion.Trigger>Trigger</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>Panel</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
      flush();

      expect(renderSpy.mock.calls.some(([state]) => state.open === true)).toBe(true);
      expect(
        renderSpy.mock.calls.some(([state]) => state.open === true && state.hidden === true),
      ).toBe(false);
      expect(screen.getByTestId('item')).toHaveAttribute('data-open');
    });
  });
});
