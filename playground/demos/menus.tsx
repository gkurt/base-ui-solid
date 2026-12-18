import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Tooltip } from '../../src/tooltip';
import { Menu } from '../../src/menu';
import { Select } from '../../src/select';
import './menus.css';

const ChevronDown = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="M1 3.5L5 7.5L9 3.5" stroke="currentColor" stroke-width="1.5" />
  </svg>
);
const ChevronRight = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="M3.5 9L7.5 5L3.5 1" stroke="currentColor" stroke-width="1.5" />
  </svg>
);
const Check = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="M1.5 5.5L4 8L8.5 2" stroke="currentColor" stroke-width="1.6" />
  </svg>
);
const Arrow = () => (
  <svg width="20" height="10" viewBox="0 0 20 10" fill="none">
    <path d="M0 0 L10 9 L20 0 Z" fill="currentColor" />
  </svg>
);

function ToolbarTooltip(props: { label: string; children: JSX.Element }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger class="mx-icon-button" aria-label={props.label}>
        {props.children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={10}>
          <Tooltip.Popup class="mx-tooltip">
            <Tooltip.Arrow class="mx-tooltip-arrow">
              <Arrow />
            </Tooltip.Arrow>
            {props.label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function TooltipDemo() {
  return (
    <Tooltip.Provider delay={500}>
      <div class="mx-toolbar">
        <ToolbarTooltip label="Bold">
          <b>B</b>
        </ToolbarTooltip>
        <ToolbarTooltip label="Italic">
          <i>I</i>
        </ToolbarTooltip>
        <ToolbarTooltip label="Underline">
          <u>U</u>
        </ToolbarTooltip>
      </div>
    </Tooltip.Provider>
  );
}

function MenuDemo() {
  const [last, setLast] = createSignal('—');
  const [sort, setSort] = createSignal('date');
  return (
    <div class="mx-row">
      <Menu.Root>
        <Menu.Trigger class="mx-button">
          Song <ChevronDown />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={8}>
            <Menu.Popup class="mx-popup">
              <Menu.Item class="mx-item" onClick={() => setLast('Add to Library')}>
                Add to Library
              </Menu.Item>
              <Menu.Item class="mx-item" onClick={() => setLast('Add to Playlist')}>
                Add to Playlist
              </Menu.Item>
              <Menu.Item class="mx-item" disabled>
                Download (disabled)
              </Menu.Item>
              <Menu.Separator class="mx-separator" />
              <Menu.CheckboxItem class="mx-item mx-check-item" defaultChecked>
                <Menu.CheckboxItemIndicator class="mx-indicator">
                  <Check />
                </Menu.CheckboxItemIndicator>
                <span class="mx-check-text">Show lyrics</span>
              </Menu.CheckboxItem>
              <Menu.Separator class="mx-separator" />
              <Menu.Group>
                <Menu.GroupLabel class="mx-group-label">Sort by</Menu.GroupLabel>
                <Menu.RadioGroup value={sort()} onValueChange={setSort}>
                  {['date', 'name', 'type'].map((v) => (
                    <Menu.RadioItem class="mx-item mx-check-item" value={v}>
                      <Menu.RadioItemIndicator class="mx-indicator">
                        <Check />
                      </Menu.RadioItemIndicator>
                      <span class="mx-check-text">{v[0].toUpperCase() + v.slice(1)}</span>
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              </Menu.Group>
              <Menu.Separator class="mx-separator" />
              <Menu.SubmenuRoot>
                <Menu.SubmenuTrigger class="mx-item mx-submenu-trigger">
                  Share <ChevronRight />
                </Menu.SubmenuTrigger>
                <Menu.Portal>
                  <Menu.Positioner alignOffset={-4} sideOffset={-4}>
                    <Menu.Popup class="mx-popup">
                      <Menu.Item class="mx-item" onClick={() => setLast('Copy link')}>
                        Copy link
                      </Menu.Item>
                      <Menu.Item class="mx-item" onClick={() => setLast('Email')}>
                        Email
                      </Menu.Item>
                      <Menu.Item class="mx-item" onClick={() => setLast('Messages')}>
                        Messages
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.SubmenuRoot>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <span class="mx-note">
        Last action: <strong>{last()}</strong> · sort: <strong>{sort()}</strong>
      </span>
    </div>
  );
}

const fonts = [
  { value: 'sans', label: 'Sans-serif' },
  { value: 'serif', label: 'Serif' },
  { value: 'mono', label: 'Monospace' },
  { value: 'cursive', label: 'Cursive' },
];

function SelectDemo() {
  const [font, setFont] = createSignal<string | null>(null);
  return (
    <div class="mx-row">
      <Select.Root items={fonts} value={font()} onValueChange={setFont} name="font">
        <Select.Trigger class="mx-button mx-select-trigger">
          <Select.Value placeholder="Select font" />
          <Select.Icon class="mx-select-icon">
            <ChevronDown />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner sideOffset={8}>
            <Select.Popup class="mx-popup mx-select-popup">
              {fonts.map((f) => (
                <Select.Item class="mx-item mx-check-item" value={f.value}>
                  <Select.ItemIndicator class="mx-indicator">
                    <Check />
                  </Select.ItemIndicator>
                  <Select.ItemText class="mx-check-text">{f.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
      <span class="mx-note">
        value: <strong>{font() ?? 'null'}</strong>
      </span>
    </div>
  );
}

function MultiSelectDemo() {
  const [tags, setTags] = createSignal<string[]>(['solid']);
  const options = ['solid', 'react', 'vue', 'svelte', 'angular'];
  return (
    <Select.Root multiple value={tags()} onValueChange={setTags}>
      <Select.Trigger class="mx-button mx-select-trigger">
        <Select.Value placeholder="Frameworks">
          {(v: string[]) => (v.length ? `${v.length} selected: ${v.join(', ')}` : 'Frameworks')}
        </Select.Value>
        <Select.Icon class="mx-select-icon">
          <ChevronDown />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={8}>
          <Select.Popup class="mx-popup mx-select-popup">
            {options.map((o) => (
              <Select.Item class="mx-item mx-check-item" value={o}>
                <Select.ItemIndicator class="mx-indicator">
                  <Check />
                </Select.ItemIndicator>
                <Select.ItemText class="mx-check-text">{o}</Select.ItemText>
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

export default [
  { title: 'Tooltip (grouped by Provider)', render: () => <TooltipDemo /> },
  { title: 'Menu (checkbox, radio, submenu)', render: () => <MenuDemo /> },
  { title: 'Select', render: () => <SelectDemo /> },
  { title: 'Select (multiple)', render: () => <MultiSelectDemo /> },
] satisfies { title: string; render: () => JSX.Element }[];
