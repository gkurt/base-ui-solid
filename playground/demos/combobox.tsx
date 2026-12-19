import { For, createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Combobox } from '../../src/combobox';
import './combobox.css';

const fruits = ['Apple', 'Apricot', 'Banana', 'Blueberry', 'Cherry', 'Grape', 'Mango', 'Orange', 'Peach'];

function Items() {
  return (
    <>
      <Combobox.Empty class="cb-empty">No fruit found.</Combobox.Empty>
      <Combobox.List>
        {(item: string) => (
          <Combobox.Item class="cb-item" value={item} disabled={item === 'Grape'}>
            <Combobox.ItemIndicator class="cb-indicator">✓</Combobox.ItemIndicator>
            {item}
          </Combobox.Item>
        )}
      </Combobox.List>
    </>
  );
}

function SingleDemo() {
  const [value, setValue] = createSignal<string | null>(null);
  return (
    <div>
      <Combobox.Root items={fruits} value={value()} onValueChange={(next) => setValue(next)}>
        <Combobox.InputGroup class="cb-input-group">
          <Combobox.Input class="cb-input" placeholder="Choose a fruit" />
          <Combobox.Clear class="cb-button" aria-label="Clear" />
          <Combobox.Trigger class="cb-button" aria-label="Open">
            <Combobox.Icon />
          </Combobox.Trigger>
        </Combobox.InputGroup>
        <Combobox.Portal>
          <Combobox.Positioner sideOffset={4}>
            <Combobox.Popup class="cb-popup">
              <Items />
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <p class="cb-status">Selected: {value() ?? 'none'}</p>
    </div>
  );
}

function MultipleDemo() {
  const [value, setValue] = createSignal<string[]>(['Cherry']);
  return (
    <div>
      <Combobox.Root items={fruits} multiple value={value()} onValueChange={(next) => setValue(next)}>
        <Combobox.Chips class="cb-chips">
          <Combobox.Value>
            {(selected: string[]) => (
              <For each={selected}>
                {(item) => (
                  <Combobox.Chip class="cb-chip">
                    {item}
                    <Combobox.ChipRemove class="cb-button" aria-label={`Remove ${item}`}>
                      ×
                    </Combobox.ChipRemove>
                  </Combobox.Chip>
                )}
              </For>
            )}
          </Combobox.Value>
          <Combobox.Input class="cb-input" placeholder="Add fruit" />
        </Combobox.Chips>
        <Combobox.Portal>
          <Combobox.Positioner sideOffset={4}>
            <Combobox.Popup class="cb-popup">
              <Items />
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <p class="cb-status">Selected: {value().join(', ') || 'none'}</p>
    </div>
  );
}

const grouped = [
  { value: 'Fruit', items: ['Apple', 'Banana', 'Cherry'] },
  { value: 'Vegetables', items: ['Carrot', 'Leek', 'Pepper'] },
];

function GroupedDemo() {
  return (
    <Combobox.Root items={grouped} autoHighlight>
      <Combobox.Input class="cb-input cb-input-group" placeholder="Fruit or vegetable" />
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4}>
          <Combobox.Popup class="cb-popup">
            <Combobox.Empty class="cb-empty">Nothing found.</Combobox.Empty>
            <Combobox.List>
              {(group: (typeof grouped)[number]) => (
                <Combobox.Group items={group.items}>
                  <Combobox.GroupLabel class="cb-group-label">{group.value}</Combobox.GroupLabel>
                  <Combobox.Collection>
                    {(item: string) => (
                      <Combobox.Item class="cb-item" value={item}>
                        {item}
                      </Combobox.Item>
                    )}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function InputInsidePopupDemo() {
  return (
    <Combobox.Root items={fruits} defaultValue="Mango">
      <Combobox.Trigger class="cb-input-group cb-button">
        <Combobox.Value placeholder="Pick a fruit" /> <Combobox.Icon />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4}>
          <Combobox.Popup class="cb-popup">
            <Combobox.Input class="cb-input" placeholder="Search" />
            <Items />
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function InlineDemo() {
  return (
    <Combobox.Root items={fruits} inline open>
      <Combobox.Input class="cb-input cb-input-group" placeholder="Filter inline" />
      <div class="cb-inline">
        <Items />
      </div>
    </Combobox.Root>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Combobox', render: () => <SingleDemo /> },
  { title: 'Combobox (multiple, chips)', render: () => <MultipleDemo /> },
  { title: 'Combobox (groups, autoHighlight)', render: () => <GroupedDemo /> },
  { title: 'Combobox (input inside popup)', render: () => <InputInsidePopupDemo /> },
  { title: 'Combobox (inline)', render: () => <InlineDemo /> },
];

export default demos;
