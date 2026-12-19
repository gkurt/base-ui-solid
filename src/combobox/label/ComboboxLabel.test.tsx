// Port of packages/react/src/combobox/label/ComboboxLabel.test.tsx
// Dropped:
// - `prop: render` ('labels the trigger with the id of the render element', 'does not reference a
//   missing id when the render element removes it'): a Solid `render` is a tag name or an opaque
//   callback, never an element whose `id` prop could be read (see internals/resolveRenderedId.ts).
// Adapted: there is no `SafeReact.captureOwnerStack` to stub, so the warning cases only check the
// `console.error` calls; the log-once cache is reset before each case (upstream's setup does it).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'test-utils';
import { reset as resetLoggedErrors } from '../../base-utils/error';
import { Combobox } from '..';
import { flushMicrotasks } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';
import { isJSDOM } from '../../base-utils/testUtils';

describe('<Combobox.Label />', () => {
  describeConformance((props) => <Combobox.Label {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Combobox.Root>
          {node()}
          <Combobox.Trigger>Open</Combobox.Trigger>
          <Combobox.Portal>
            <Combobox.Positioner>
              <Combobox.Popup>
                <Combobox.Input />
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      ));
    },
  }));

  beforeEach(() => {
    resetLoggedErrors();
  });

  it('warns without relying on React.captureOwnerStack when labeling an external input', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Combobox.Root>
          <Combobox.Label>Fruit</Combobox.Label>
          <Combobox.Input />
        </Combobox.Root>
      ));
      await flushMicrotasks();

      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('<Combobox.Label> labels <Combobox.Trigger> only.'),
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it.skipIf(!isJSDOM)('does not run the development warning in production', async () => {
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Combobox.Root>
          <Combobox.Label>Fruit</Combobox.Label>
          <Combobox.Input />
        </Combobox.Root>
      ));
      await flushMicrotasks();

      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
      process.env.NODE_ENV = nodeEnv;
    }
  });
});
