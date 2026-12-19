// Port of packages/react/src/accordion/item/AccordionItem.test.tsx
// Solid: rendered with `test-utils` (synchronous, so the missing-context error throws from
// `render`); `user` is `@testing-library/user-event`. The `render` callback runs once in Solid,
// so the state spy reads the state reactively from inside the rendered element instead of
// relying on re-renders.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createRenderEffect } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { Accordion } from '..';
import { isJSDOM } from '../../base-utils/testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Accordion.Item />', () => {
  it('throws when rendered outside an Accordion.Root', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Accordion.Item />)).toThrow(
        'AccordionRootContext is missing. Accordion parts must be placed within <Accordion.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  describeConformance((props) => <Accordion.Item {...props} />, () => ({
    render: (node) => {
      return render(() => <Accordion.Root>{node()}</Accordion.Root>);
    },
    refInstanceof: window.HTMLDivElement,
  }));

  describe('state', () => {
    it.skipIf(isJSDOM)(
      'does not report hidden=true after the item has started opening',
      async () => {
        const renderSpy = vi.fn();
        render(() => (
          <Accordion.Root>
            <Accordion.Item
              render={(props, state) => {
                createRenderEffect(
                  () => ({ open: state.open, hidden: state.hidden }),
                  (snapshot) => {
                    renderSpy(snapshot);
                  },
                );
                return <div {...props} />;
              }}
            >
              <Accordion.Header>
                <Accordion.Trigger>Trigger</Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel>Panel</Accordion.Panel>
            </Accordion.Item>
          </Accordion.Root>
        ));
        const user = userEvent.setup();

        await user.click(screen.getByRole('button', { name: 'Trigger' }));
        flush();

        expect(
          renderSpy.mock.calls.some(([state]) => state.open === true && state.hidden === true),
        ).toBe(false);
      },
    );
  });
});
