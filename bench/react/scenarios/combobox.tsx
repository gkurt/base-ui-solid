import * as React from 'react';
import { Combobox } from '@base-ui/react/combobox';
import { makeItems } from '../../shared/data';

export function ComboboxScenario({ n = 1000 }: { n?: number }) {
  const items = React.useMemo(() => makeItems(n), [n]);
  const [value, setValue] = React.useState<string | null>(null);
  return (
    <div>
      <Combobox.Root items={items} value={value} onValueChange={(v) => setValue(v as string | null)}>
        <div className="cb-group">
          <Combobox.Input className="input" placeholder="Search…" aria-label="Search items" />
          <Combobox.Trigger className="icon-btn" aria-label="Open">
            ▾
          </Combobox.Trigger>
        </div>
        <Combobox.Portal>
          <Combobox.Positioner className="positioner" sideOffset={4}>
            <Combobox.Popup className="popup cb-popup">
              <Combobox.Empty className="empty">No results</Combobox.Empty>
              <Combobox.List>
                {(item: string) => (
                  <Combobox.Item key={item} value={item} className="item">
                    <Combobox.ItemIndicator className="ind">✓</Combobox.ItemIndicator>
                    {item}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <p id="cb-status">Selected: {value ?? 'none'}</p>
    </div>
  );
}
