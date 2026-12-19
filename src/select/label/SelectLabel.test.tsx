// Port of packages/react/src/select/label/SelectLabel.test.tsx
// Dropped: the `prop: render` cases that read the `id` of a render element ('labels the trigger
// with the id of the render element', 'does not reference a missing id when the render element
// removes it'): a Solid `render` is a tag name or an opaque callback, never an element whose `id`
// prop could be read (see internals/resolveRenderedId.ts).
import { describe } from 'vitest';
import { render } from 'test-utils';
import { Select } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.Label />', () => {
  describeConformance((props) => <Select.Label {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Select.Root>
          {node()}
          <Select.Trigger />
          <Select.Portal>
            <Select.Positioner />
          </Select.Portal>
        </Select.Root>
      ));
    },
  }));
});
