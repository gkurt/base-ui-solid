// Port of packages/react/src/accordion/header/AccordionHeader.test.tsx
// Solid: rendered with `test-utils` (synchronous, so the missing-context error throws from
// `render`).
import { describe, expect, it, vi } from 'vitest';
import { render } from 'test-utils';
import { Accordion } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Accordion.Header />', () => {
  it('throws when rendered outside an Accordion.Item', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Accordion.Header />)).toThrow(
        'AccordionItemContext is missing. Accordion parts must be placed within <Accordion.Item>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describeConformance((props) => <Accordion.Header {...props} />, () => ({
    render: (node) =>
      render(() => (
        <Accordion.Root>
          <Accordion.Item>{node()}</Accordion.Item>
        </Accordion.Root>
      )),
    refInstanceof: window.HTMLHeadingElement,
  }));
});
