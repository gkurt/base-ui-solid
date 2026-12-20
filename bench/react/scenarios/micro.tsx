import * as React from 'react';
import { Button } from '@base-ui/react/button';
import { Checkbox } from '@base-ui/react/checkbox';
import { Switch } from '@base-ui/react/switch';
import { Progress } from '@base-ui/react/progress';
import { NumberField } from '@base-ui/react/number-field';
import { Tooltip } from '@base-ui/react/tooltip';
import { Popover } from '@base-ui/react/popover';
import { Menu } from '@base-ui/react/menu';
import { Select } from '@base-ui/react/select';
import { MICRO } from '../../shared/micro';

const items = ['One', 'Two', 'Three', 'Four'].map((v) => ({ value: v, label: v }));

const one: Record<(typeof MICRO)[number], (i: number) => React.ReactNode> = {
  plain: (i) => <button className="btn">Item {i}</button>,
  button: (i) => <Button className="btn">Item {i}</Button>,
  checkbox: () => (
    <Checkbox.Root className="cb" defaultChecked>
      <Checkbox.Indicator className="cb-ind">✓</Checkbox.Indicator>
    </Checkbox.Root>
  ),
  switch: () => (
    <Switch.Root className="switch">
      <Switch.Thumb className="thumb" />
    </Switch.Root>
  ),
  progress: (i) => (
    <Progress.Root className="progress" value={i % 100}>
      <Progress.Track className="track">
        <Progress.Indicator className="indicator" />
      </Progress.Track>
    </Progress.Root>
  ),
  numberfield: (i) => (
    <NumberField.Root defaultValue={i}>
      <NumberField.Group className="num-group">
        <NumberField.Decrement className="num-btn">−</NumberField.Decrement>
        <NumberField.Input className="num-input" />
        <NumberField.Increment className="num-btn">+</NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  ),
  tooltip: (i) => (
    <Tooltip.Root>
      <Tooltip.Trigger className="badge">Item {i}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner className="positioner">
          <Tooltip.Popup className="tooltip">Tip {i}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  ),
  popover: (i) => (
    <Popover.Root>
      <Popover.Trigger className="btn">Item {i}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="positioner">
          <Popover.Popup className="popup">Popover {i}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  ),
  menu: (i) => (
    <Menu.Root>
      <Menu.Trigger className="icon-btn">Item {i}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="positioner">
          <Menu.Popup className="popup">
            <Menu.Item className="item">Edit</Menu.Item>
            <Menu.Item className="item">Delete</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  ),
  select: () => (
    <Select.Root items={items} defaultValue="One">
      <Select.Trigger className="select-trigger">
        <Select.Value />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="positioner">
          <Select.Popup className="popup">
            <Select.List>
              {items.map((it) => (
                <Select.Item key={it.value} value={it.value} className="item">
                  <Select.ItemText>{it.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  ),
};

export function MicroScenario({ n = 300, c = 0 }: { n?: number; c?: number }) {
  const render = one[MICRO[c]];
  return (
    <div className="micro">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} data-cell={i}>
          {render(i)}
        </div>
      ))}
    </div>
  );
}
