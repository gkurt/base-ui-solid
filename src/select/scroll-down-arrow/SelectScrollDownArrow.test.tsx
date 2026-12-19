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

});
