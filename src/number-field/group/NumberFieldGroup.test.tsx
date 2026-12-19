// Port of packages/react/src/number-field/group/NumberFieldGroup.test.tsx
import { createSignal } from 'solid-js';
import { screen, fireEvent, flush, waitFor } from 'test-utils';
import { render, act, createClock, pasteText } from '../test-utils';
import { NumberField } from '../index';
import { expect, describe, it } from 'vitest';

describe('<NumberField.Group />', () => {
  

  it('has role prop', async () => {
    render(() => <NumberField.Root>
        <NumberField.Group />
      </NumberField.Root>,
    );
    expect(screen.queryByRole('group')).not.toBe(null);
  });
});
