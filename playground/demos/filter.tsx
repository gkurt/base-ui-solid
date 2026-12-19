import { For, createSignal } from 'solid-js';
import { Menu } from '../../src/menu';
import { Select } from '../../src/select';
import './filter.css';

const actions = [
  { group: 'File', items: ['New file', 'Open…', 'Save', 'Save as…'] },
  { group: 'Edit', items: ['Undo', 'Redo', 'Cut', 'Copy', 'Paste'] },
];
const folders = ['Projects', 'Archive', 'Personal', 'Shared'];
const countries = [
  { value: 'au', label: 'Australia' },
  { value: 'br', label: 'Brazil' },
  { value: 'ca', label: 'Canada' },
  { value: 'fr', label: 'France' },
  { value: 'de', label: 'Germany' },
  { value: 'jp', label: 'Japan' },
  { value: 'ch', label: 'Switzerland' },
];

function Search(props: { label: string; part: 'menu' | 'select' }) {
  const Input = props.part === 'menu' ? Menu.Input : Select.Input;
  const Clear = props.part === 'menu' ? Menu.Clear : Select.Clear;
  return (
    <div class="fx-search">
      <Input class="fx-input" placeholder="Search…" aria-label={props.label} />
      <Clear class="fx-clear">Clear</Clear>
    </div>
  );
}

function FilterMenuDemo() {
  const [last, setLast] = createSignal('nothing');
  return (
    <div class="fx-row">
      <Menu.FilterProvider autoHighlight>
        <Menu.Root>
          <Menu.Trigger class="fx-button">Actions</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner sideOffset={6}>
              <Menu.Popup class="fx-popup">
                <Search label="Filter actions" part="menu" />
                <Menu.Empty class="fx-empty">No matching actions</Menu.Empty>
                <Menu.List class="fx-list">
                  <For each={actions}>
                    {(section) => (
                      <Menu.Group>
                        <Menu.GroupLabel class="fx-group-label">{section.group}</Menu.GroupLabel>
                        <For each={section.items}>
                          {(item) => (
                            <Menu.Item class="fx-item" onClick={() => setLast(item)}>
                              {item}
                            </Menu.Item>
                          )}
                        </For>
                      </Menu.Group>
                    )}
                  </For>
                  <Menu.FilterProvider>
                    <Menu.SubmenuRoot>
                      <Menu.SubmenuTrigger class="fx-item">Move to ›</Menu.SubmenuTrigger>
                      <Menu.Portal>
                        <Menu.Positioner>
                          <Menu.Popup class="fx-popup">
                            <Search label="Filter folders" part="menu" />
                            <Menu.Empty class="fx-empty">No folders</Menu.Empty>
                            <Menu.List class="fx-list">
                              <For each={folders}>
                                {(folder) => (
                                  <Menu.Item class="fx-item" onClick={() => setLast(`Move to ${folder}`)}>
                                    {folder}
                                  </Menu.Item>
                                )}
                              </For>
                            </Menu.List>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.SubmenuRoot>
                  </Menu.FilterProvider>
                </Menu.List>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </Menu.FilterProvider>
      <span>Last action: {last()}</span>
    </div>
  );
}

function FilterSelectDemo(props: { multiple?: boolean }) {
  const [query, setQuery] = createSignal('');
  return (
    <div class="fx-row">
      <Select.FilterProvider value={query()} onValueChange={(next) => setQuery(next)}>
        <Select.Root items={countries} multiple={props.multiple} defaultValue={props.multiple ? ['fr'] : 'fr'}>
          <Select.Trigger class="fx-button">
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner sideOffset={6}>
              <Select.Popup class="fx-popup">
                <Search label="Filter countries" part="select" />
                <Select.Empty class="fx-empty">No countries match “{query()}”</Select.Empty>
                <Select.List class="fx-list">
                  <For each={countries}>
                    {(country) => (
                      <Select.Item class="fx-item" value={country.value}>
                        <Select.ItemIndicator class="fx-indicator">✓</Select.ItemIndicator>
                        <Select.ItemText>{country.label}</Select.ItemText>
                      </Select.Item>
                    )}
                  </For>
                </Select.List>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </Select.FilterProvider>
      <span>Query: “{query()}”</span>
    </div>
  );
}

export default [
  { title: 'Filterable Menu', render: () => <FilterMenuDemo /> },
  { title: 'Filterable Select', render: () => <FilterSelectDemo /> },
  { title: 'Filterable multiple Select', render: () => <FilterSelectDemo multiple /> },
];
