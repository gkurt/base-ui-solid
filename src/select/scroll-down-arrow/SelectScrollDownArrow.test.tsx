// Port of packages/react/src/select/scroll-down-arrow/SelectScrollDownArrow.test.tsx
// Upstream only runs `describeConformance` (not ported). Solid-only test: a minimal render check
// standing in for the conformance suite's "renders a div and forwards props" coverage.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Select } from '..';
import { flushMicrotasks } from '../testUtils';

describe('<Select.ScrollDownArrow />', () => {
  // Solid-only test
  it('renders a hidden div while kept mounted', async () => {
    render(() => (
      <Select.Root open>
        <Select.Positioner>
          <Select.ScrollDownArrow keepMounted data-testid="arrow" class="arrow" />
        </Select.Positioner>
      </Select.Root>
    ));
    await flushMicrotasks();

    const arrow = screen.getByTestId('arrow');
    expect(arrow.tagName).toBe('DIV');
    expect(arrow).toHaveAttribute('aria-hidden', 'true');
    expect(arrow).toHaveClass('arrow');
    expect(arrow).not.toHaveAttribute('data-visible');
    expect(arrow).toHaveAttribute('data-side');
  });
});
