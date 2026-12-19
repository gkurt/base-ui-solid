import { it, expect } from 'vitest';
import { render, screen, waitFor } from 'test-utils';
import { Select } from '..';
import { flushMicrotasks } from '../testUtils';
import { pressWithTouch } from '../../../test/pointer';
it('dbg', async () => {
  render(() => (
    <Select.Root>
      <Select.Trigger>Open</Select.Trigger>
      <Select.Portal>
        <Select.Positioner data-testid="pos">
          <Select.Popup>
            <Select.Item>Item</Select.Item>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  ));
  const trigger = screen.getByRole('combobox');
  trigger.addEventListener('pointerdown', (e) => console.log('pd', (e as PointerEvent).pointerType, e.defaultPrevented), true);
  trigger.addEventListener('pointerdown', (e) => console.log('pd-bubble', (e as PointerEvent).pointerType, e.defaultPrevented));
  pressWithTouch(trigger);
  await flushMicrotasks();
  for (let i=0;i<6;i++){ console.log('style'+i, document.querySelector('[data-testid=pos]')?.getAttribute('style')?.slice(0,20)); await new Promise((r) => setTimeout(r, 0)); }
  const popup = await screen.findByRole('listbox');
  console.log('style', popup.parentElement!.getAttribute('style'));
  await new Promise((r) => setTimeout(r, 50));
  console.log('style', popup.parentElement!.getAttribute('style'));
});
