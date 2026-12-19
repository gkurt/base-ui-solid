// Port of packages/react/src/select/scroll-down-arrow/SelectScrollDownArrow.test.tsx
// Upstream only runs `describeConformance`. Solid-only test: a minimal render check, kept
// alongside it.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Select } from '..';
import { flushMicrotasks } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.ScrollDownArrow />', () => {
  describeConformance((props) => <Select.ScrollDownArrow keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root open>
          <Select.Positioner>{node()}</Select.Positioner>
        </Select.Root>
      ));
    },
  }));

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
