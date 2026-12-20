import { createSignal } from 'solid-js';
import { Combobox } from '../../../src/combobox';
import { makeItems } from '../../shared/data';

export function ComboboxScenario(props: { n?: number }) {
  const items = makeItems(props.n ?? 1000);
  const [value, setValue] = createSignal<string | null>(null);
  return (
    <div>
      <Combobox.Root items={items} value={value()} onValueChange={(v) => setValue(v as string | null)}>
        <div class="cb-group">
          <Combobox.Input class="input" placeholder="Search…" aria-label="Search items" />
          <Combobox.Trigger class="icon-btn" aria-label="Open">
            ▾
          </Combobox.Trigger>
        </div>
        <Combobox.Portal>
          <Combobox.Positioner class="positioner" sideOffset={4}>
            <Combobox.Popup class="popup cb-popup">
              <Combobox.Empty class="empty">No results</Combobox.Empty>
              <Combobox.List>
                {(item: string) => (
                  <Combobox.Item value={item} class="item">
                    <Combobox.ItemIndicator class="ind">✓</Combobox.ItemIndicator>
                    {item}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <p id="cb-status">Selected: {value() ?? 'none'}</p>
    </div>
  );
}
