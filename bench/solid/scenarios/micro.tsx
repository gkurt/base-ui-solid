import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Button } from '../../../src/button';
import { Checkbox } from '../../../src/checkbox';
import { Switch } from '../../../src/switch';
import { Progress } from '../../../src/progress';
import { NumberField } from '../../../src/number-field';
import { Tooltip } from '../../../src/tooltip';
import { Popover } from '../../../src/popover';
import { Menu } from '../../../src/menu';
import { Select } from '../../../src/select';
import { MICRO } from '../../shared/micro';

const items = ['One', 'Two', 'Three', 'Four'].map((v) => ({ value: v, label: v }));

const one: Record<(typeof MICRO)[number], (i: number) => JSX.Element> = {
  plain: (i) => <button class="btn">Item {i}</button>,
  button: (i) => <Button class="btn">Item {i}</Button>,
  checkbox: () => (
    <Checkbox.Root class="cb" defaultChecked>
      <Checkbox.Indicator class="cb-ind">✓</Checkbox.Indicator>
    </Checkbox.Root>
  ),
  switch: () => (
    <Switch.Root class="switch">
      <Switch.Thumb class="thumb" />
    </Switch.Root>
  ),
  progress: (i) => (
    <Progress.Root class="progress" value={i % 100}>
      <Progress.Track class="track">
        <Progress.Indicator class="indicator" />
      </Progress.Track>
    </Progress.Root>
  ),
  numberfield: (i) => (
    <NumberField.Root defaultValue={i}>
      <NumberField.Group class="num-group">
        <NumberField.Decrement class="num-btn">−</NumberField.Decrement>
        <NumberField.Input class="num-input" />
        <NumberField.Increment class="num-btn">+</NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  ),
  tooltip: (i) => (
    <Tooltip.Root>
      <Tooltip.Trigger class="badge">Item {i}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner class="positioner">
          <Tooltip.Popup class="tooltip">Tip {i}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  ),
  popover: (i) => (
    <Popover.Root>
      <Popover.Trigger class="btn">Item {i}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner class="positioner">
          <Popover.Popup class="popup">Popover {i}</Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  ),
  menu: (i) => (
    <Menu.Root>
      <Menu.Trigger class="icon-btn">Item {i}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner class="positioner">
          <Menu.Popup class="popup">
            <Menu.Item class="item">Edit</Menu.Item>
            <Menu.Item class="item">Delete</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  ),
  select: () => (
    <Select.Root items={items} defaultValue="One">
      <Select.Trigger class="select-trigger">
        <Select.Value />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner class="positioner">
          <Select.Popup class="popup">
            <Select.List>
              <For each={items}>
                {(it) => (
                  <Select.Item value={it.value} class="item">
                    <Select.ItemText>{it.label}</Select.ItemText>
                  </Select.Item>
                )}
              </For>
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  ),
};

export function MicroScenario(props: { n?: number; c?: number }) {
  const render = one[MICRO[props.c ?? 0]];
  const cells = Array.from({ length: props.n ?? 300 }, (_, i) => i);
  return (
    <div class="micro">
      <For each={cells}>{(i) => <div data-cell={i}>{render(i)}</div>}</For>
    </div>
  );
}
