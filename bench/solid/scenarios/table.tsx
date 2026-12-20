import { For, createMemo, createStore, onCleanup } from 'solid-js';
import { Checkbox } from '../../../src/checkbox';
import { Switch } from '../../../src/switch';
import { Select } from '../../../src/select';
import { NumberField } from '../../../src/number-field';
import { Tooltip } from '../../../src/tooltip';
import { Menu } from '../../../src/menu';
import { Progress } from '../../../src/progress';
import { makeRows, ROLES, type Row } from '../../shared/data';
import { registerOp } from '../../shared/harness';

const roleItems = ROLES.map((r) => ({ value: r, label: r }));

function TableRow(props: { row: Row; update: (id: number, patch: Partial<Row>) => void }) {
  const row = props.row;
  return (
    <div class="row" data-row={row.id}>
      <Checkbox.Root class="cb" checked={row.selected} onCheckedChange={(c) => props.update(row.id, { selected: c })} aria-label={`Select ${row.name}`}>
        <Checkbox.Indicator class="cb-ind">✓</Checkbox.Indicator>
      </Checkbox.Root>
      <div>
        <div>{row.name}</div>
        <div class="muted">{row.email}</div>
      </div>
      <Tooltip.Root>
        <Tooltip.Trigger class={`badge ${row.status}`}>{row.status}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner class="positioner" sideOffset={6}>
            <Tooltip.Popup class="tooltip">
              {row.name} is {row.status}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Switch.Root class="switch" checked={row.active} onCheckedChange={(v) => props.update(row.id, { active: v })} aria-label="Active">
        <Switch.Thumb class="thumb" />
      </Switch.Root>
      <Select.Root items={roleItems} value={row.role} onValueChange={(v) => props.update(row.id, { role: v as string })}>
        <Select.Trigger class="select-trigger">
          <Select.Value />
          <Select.Icon>▾</Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner class="positioner" sideOffset={4}>
            <Select.Popup class="popup">
              <Select.List>
                <For each={roleItems}>
                  {(it) => (
                    <Select.Item value={it.value} class="item">
                      <Select.ItemIndicator class="ind">✓</Select.ItemIndicator>
                      <Select.ItemText>{it.label}</Select.ItemText>
                    </Select.Item>
                  )}
                </For>
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
      <NumberField.Root value={row.quota} onValueChange={(v) => props.update(row.id, { quota: v ?? 0 })} min={0} max={10000} step={10}>
        <NumberField.Group class="num-group">
          <NumberField.Decrement class="num-btn">−</NumberField.Decrement>
          <NumberField.Input class="num-input" aria-label="Quota" />
          <NumberField.Increment class="num-btn">+</NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
      <Progress.Root class="progress" value={row.usage} aria-label="Usage">
        <Progress.Track class="track">
          <Progress.Indicator class="indicator" />
        </Progress.Track>
      </Progress.Root>
      <Menu.Root>
        <Menu.Trigger class="icon-btn" aria-label="Row actions">
          ⋯
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner class="positioner" sideOffset={4} align="end">
            <Menu.Popup class="popup">
              <Menu.Item class="item">Edit</Menu.Item>
              <Menu.Item class="item">Duplicate</Menu.Item>
              <Menu.Item class="item">Reset password</Menu.Item>
              <Menu.Separator class="sep" />
              <Menu.Item class="item danger">Delete</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}

export function TableScenario(props: { n?: number }) {
  const [state, setState] = createStore({ rows: makeRows(props.n ?? 250) });
  const update = (id: number, patch: Partial<Row>) =>
    setState((s) => {
      Object.assign(s.rows[id], patch);
    });

  onCleanup(
    registerOp('updateEvery10th', () =>
      setState((s) => {
        s.rows.forEach((r, i) => {
          if (i % 10 === 0) r.role = ROLES[(ROLES.indexOf(r.role) + 1) % ROLES.length];
        });
      }),
    ),
  );

  const selectedCount = createMemo(() => state.rows.reduce((c, r) => c + (r.selected ? 1 : 0), 0));
  const all = () => selectedCount() === state.rows.length;
  return (
    <Tooltip.Provider delay={0} closeDelay={0}>
      <div class="table">
        <div class="row header">
          <Checkbox.Root
            class="cb"
            id="select-all"
            checked={all()}
            indeterminate={selectedCount() > 0 && !all()}
            onCheckedChange={(c) =>
              setState((s) => {
                s.rows.forEach((r) => {
                  r.selected = c;
                });
              })
            }
            aria-label="Select all"
          >
            <Checkbox.Indicator class="cb-ind">{all() ? '✓' : '–'}</Checkbox.Indicator>
          </Checkbox.Root>
          <div>User ({selectedCount()} selected)</div>
          <div>Status</div>
          <div>Active</div>
          <div>Role</div>
          <div>Quota</div>
          <div>Usage</div>
          <div />
        </div>
        <For each={state.rows}>{(row) => <TableRow row={row} update={update} />}</For>
      </div>
    </Tooltip.Provider>
  );
}
