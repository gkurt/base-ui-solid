// Port of packages/react/src/accordion/header/AccordionHeader.test.tsx
// Solid: rendered with `test-utils`. Dropped: `describeConformance` (React conformance suite),
// replaced by the basic element/ref check.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Accordion } from '..';

describe('<Accordion.Header />', () => {
  it('throws when rendered outside an Accordion.Item', () => {
    expect(() => render(() => <Accordion.Header />)).toThrow(
      'AccordionItemContext is missing. Accordion parts must be placed within <Accordion.Item>.',
    );
  });

  it('renders an h3 and forwards the ref', () => {
    let element: HTMLHeadingElement | undefined;
    render(() => (
      <Accordion.Root>
        <Accordion.Item>
          <Accordion.Header data-testid="header" ref={(el) => (element = el)} />
        </Accordion.Item>
      </Accordion.Root>
    ));
    expect(screen.getByTestId('header').tagName).toBe('H3');
    expect(element).toBe(screen.getByTestId('header'));
    expect(screen.getByTestId('header')).toHaveAttribute('data-index', '0');
  });
});
