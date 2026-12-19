// Port of packages/react/src/accordion/header/AccordionHeader.test.tsx
// Solid: rendered with `test-utils`. The basic element/ref check stays alongside
// `describeConformance`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Accordion } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Accordion.Header />', () => {
  describeConformance((props) => <Accordion.Header {...props} />, () => ({
    render: (node) =>
      render(() => (
        <Accordion.Root>
          <Accordion.Item>{node()}</Accordion.Item>
        </Accordion.Root>
      )),
    refInstanceof: window.HTMLHeadingElement,
  }));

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
