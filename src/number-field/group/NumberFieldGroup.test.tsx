// Port of packages/react/src/number-field/group/NumberFieldGroup.test.tsx
import { createSignal } from 'solid-js';
import { screen, fireEvent, flush, waitFor } from 'test-utils';
import { render, act, createClock, pasteText } from '../test-utils';
import { NumberField } from '../index';
import { expect, describe, it } from 'vitest';
import { describeConformance } from '../../../test/describeConformance';

describe('<NumberField.Group />', () => {
  describeConformance((props) => <NumberField.Group {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <NumberField.Root>{node()}</NumberField.Root>);
    },
  }));

  

  it('has role prop', async () => {
    render(() => <NumberField.Root>
        <NumberField.Group />
      </NumberField.Root>,
    );
    expect(screen.queryByRole('group')).not.toBe(null);
  });
});
