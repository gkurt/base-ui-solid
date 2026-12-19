import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Autocomplete } from '../../src/autocomplete';
import './combobox.css';

const tags = ['feature', 'fix', 'bug', 'docs', 'internal', 'mobile', 'performance', 'refactor', 'release'];

function TagItems() {
  return (
    <>
      <Autocomplete.Empty class="cb-empty">No tags found.</Autocomplete.Empty>
      <Autocomplete.List>
        {(tag: string) => (
          <Autocomplete.Item class="cb-item" value={tag}>
            {tag}
          </Autocomplete.Item>
        )}
      </Autocomplete.List>
    </>
  );
}

function Popup(props: { children: JSX.Element }) {
  return (
    <Autocomplete.Portal>
      <Autocomplete.Positioner sideOffset={4}>
        <Autocomplete.Popup class="cb-popup">{props.children}</Autocomplete.Popup>
      </Autocomplete.Positioner>
    </Autocomplete.Portal>
  );
}

function ListDemo() {
  const [value, setValue] = createSignal('');
  return (
    <div>
      <Autocomplete.Root items={tags} value={value()} onValueChange={(next) => setValue(next)}>
        <Autocomplete.InputGroup class="cb-input-group">
          <Autocomplete.Input class="cb-input" placeholder="Search tags" />
          <Autocomplete.Clear class="cb-button" aria-label="Clear">
            ×
          </Autocomplete.Clear>
          <Autocomplete.Trigger class="cb-button" aria-label="Open">
            <Autocomplete.Icon />
          </Autocomplete.Trigger>
        </Autocomplete.InputGroup>
        <Popup>
          <TagItems />
        </Popup>
      </Autocomplete.Root>
      <p class="cb-status">Value: {value() || 'empty'}</p>
    </div>
  );
}

function InlineCompletionDemo() {
  return (
    <Autocomplete.Root items={tags} mode="both">
      <Autocomplete.Input class="cb-input cb-input-group" placeholder="mode=both" />
      <Popup>
        <TagItems />
      </Popup>
    </Autocomplete.Root>
  );
}

const grouped = [
  { value: 'Type', items: ['feature', 'fix', 'bug'] },
  { value: 'Area', items: ['docs', 'internal', 'mobile'] },
];

function GroupedDemo() {
  return (
    <Autocomplete.Root items={grouped} openOnInputClick>
      <Autocomplete.Input class="cb-input cb-input-group" placeholder="Grouped (opens on click)" />
      <Popup>
        <Autocomplete.Empty class="cb-empty">Nothing found.</Autocomplete.Empty>
        <Autocomplete.List>
          {(group: (typeof grouped)[number]) => (
            <Autocomplete.Group items={group.items}>
              <Autocomplete.GroupLabel class="cb-group-label">{group.value}</Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(tag: string) => (
                  <Autocomplete.Item class="cb-item" value={tag}>
                    {tag}
                  </Autocomplete.Item>
                )}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>
      </Popup>
    </Autocomplete.Root>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Autocomplete', render: () => <ListDemo /> },
  { title: 'Autocomplete (inline completion)', render: () => <InlineCompletionDemo /> },
  { title: 'Autocomplete (groups)', render: () => <GroupedDemo /> },
];

export default demos;
