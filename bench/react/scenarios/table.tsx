import * as React from 'react';
import { Checkbox } from '@base-ui/react/checkbox';
import { Switch } from '@base-ui/react/switch';
import { Select } from '@base-ui/react/select';
import { NumberField } from '@base-ui/react/number-field';
import { Tooltip } from '@base-ui/react/tooltip';
import { Menu } from '@base-ui/react/menu';
import { Progress } from '@base-ui/react/progress';
import { makeRows, ROLES, type Row } from '../../shared/data';
import { registerOp } from '../../shared/harness';

const roleItems = ROLES.map((r) => ({ value: r, label: r }));

interface RowActions {
  select(id: number, checked: boolean): void;
  setActive(id: number, active: boolean): void;
  setRole(id: number, role: string): void;
  setQuota(id: number, quota: number | null): void;
}

// Optimized React: memoized rows with stable callbacks, so an update re-renders only changed rows.
const TableRow = React.memo(function TableRow({ row, actions }: { row: Row; actions: RowActions }) {
  return (
    <div className="row" data-row={row.id}>
      <Checkbox.Root className="cb" checked={row.selected} onCheckedChange={(c) => actions.select(row.id, c)} aria-label={`Select ${row.name}`}>
        <Checkbox.Indicator className="cb-ind">✓</Checkbox.Indicator>
      </Checkbox.Root>
      <div>
        <div>{row.name}</div>
        <div className="muted">{row.email}</div>
      </div>
      <Tooltip.Root>
        <Tooltip.Trigger className={`badge ${row.status}`}>{row.status}</Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner className="positioner" sideOffset={6}>
            <Tooltip.Popup className="tooltip">
              {row.name} is {row.status}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Switch.Root className="switch" checked={row.active} onCheckedChange={(v) => actions.setActive(row.id, v)} aria-label="Active">
        <Switch.Thumb className="thumb" />
      </Switch.Root>
      <Select.Root items={roleItems} value={row.role} onValueChange={(v) => actions.setRole(row.id, v as string)}>
        <Select.Trigger className="select-trigger">
          <Select.Value />
          <Select.Icon>▾</Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner className="positioner" sideOffset={4}>
            <Select.Popup className="popup">
              <Select.List>
                {roleItems.map((it) => (
                  <Select.Item key={it.value} value={it.value} className="item">
                    <Select.ItemIndicator className="ind">✓</Select.ItemIndicator>
                    <Select.ItemText>{it.label}</Select.ItemText>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
      <NumberField.Root value={row.quota} onValueChange={(v) => actions.setQuota(row.id, v)} min={0} max={10000} step={10}>
        <NumberField.Group className="num-group">
          <NumberField.Decrement className="num-btn">−</NumberField.Decrement>
          <NumberField.Input className="num-input" aria-label="Quota" />
          <NumberField.Increment className="num-btn">+</NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
      <Progress.Root className="progress" value={row.usage} aria-label="Usage">
        <Progress.Track className="track">
          <Progress.Indicator className="indicator" />
        </Progress.Track>
      </Progress.Root>
      <Menu.Root>
        <Menu.Trigger className="icon-btn" aria-label="Row actions">
          ⋯
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="positioner" sideOffset={4} align="end">
            <Menu.Popup className="popup">
              <Menu.Item className="item">Edit</Menu.Item>
              <Menu.Item className="item">Duplicate</Menu.Item>
              <Menu.Item className="item">Reset password</Menu.Item>
              <Menu.Separator className="sep" />
              <Menu.Item className="item danger">Delete</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
});

function updateRow(rows: Row[], id: number, patch: Partial<Row>) {
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
}

export function TableScenario({ n = 250 }: { n?: number }) {
  const [rows, setRows] = React.useState(() => makeRows(n));
  const actions = React.useMemo<RowActions>(
    () => ({
      select: (id, selected) => setRows((rs) => updateRow(rs, id, { selected })),
      setActive: (id, active) => setRows((rs) => updateRow(rs, id, { active })),
      setRole: (id, role) => setRows((rs) => updateRow(rs, id, { role })),
      setQuota: (id, quota) => setRows((rs) => updateRow(rs, id, { quota: quota ?? 0 })),
    }),
    [],
  );

  React.useEffect(
    () =>
      registerOp('updateEvery10th', () =>
        setRows((rs) => rs.map((r, i) => (i % 10 === 0 ? { ...r, role: ROLES[(ROLES.indexOf(r.role) + 1) % ROLES.length] } : r))),
      ),
    [],
  );

  const selectedCount = rows.reduce((c, r) => c + (r.selected ? 1 : 0), 0);
  const all = selectedCount === rows.length;
  return (
    <Tooltip.Provider delay={0} closeDelay={0}>
      <div className="table">
        <div className="row header">
          <Checkbox.Root
            className="cb"
            id="select-all"
            checked={all}
            indeterminate={selectedCount > 0 && !all}
            onCheckedChange={(c) => setRows((rs) => rs.map((r) => (r.selected === c ? r : { ...r, selected: c })))}
            aria-label="Select all"
          >
            <Checkbox.Indicator className="cb-ind">{all ? '✓' : '–'}</Checkbox.Indicator>
          </Checkbox.Root>
          <div>User ({selectedCount} selected)</div>
          <div>Status</div>
          <div>Active</div>
          <div>Role</div>
          <div>Quota</div>
          <div>Usage</div>
          <div />
        </div>
        {rows.map((row) => (
          <TableRow key={row.id} row={row} actions={actions} />
        ))}
      </div>
    </Tooltip.Provider>
  );
}
