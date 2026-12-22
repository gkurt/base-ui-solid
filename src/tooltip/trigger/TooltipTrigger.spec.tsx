// Port of packages/react/src/tooltip/trigger/TooltipTrigger.spec.tsx
// Solid: adds cases that spread the `render` props on another part (a tooltip's trigger that is
// also a menu's trigger, a button or a toggle). Solid's JSX types `id`, `style` and `class` as
// `... | RemoveAttribute` (`false` removes the attribute), so the props a part hands to `render`
// carry `false` in those keys, and every part has to accept them, as a native element does.
import { Tooltip } from '..';
import { Button } from '../../button';
import { Toggle } from '../../toggle';
import { Menu } from '../../menu';
import { Popover } from '../../popover';
import { Select } from '../../select';
import { Combobox } from '../../combobox';

// `props: any` will error
<Tooltip.Trigger render={(props) => <button type="button" {...props} />} />;
<Tooltip.Trigger render={(props) => <input {...props} />} />;

const tooltipHandle = Tooltip.createHandle();
() => tooltipHandle.open('id');
// @ts-expect-error Anchored popups require a non-null trigger id.
() => tooltipHandle.open(null);

// The props handed to `render` spread on another part, as on a native element.
<Tooltip.Trigger render={(props) => <Button {...props}>x</Button>} />;
<Tooltip.Trigger render={(props) => <Toggle {...props}>x</Toggle>} />;
<Tooltip.Trigger render={(props) => <Menu.Trigger {...props}>x</Menu.Trigger>} />;
<Tooltip.Trigger render={(props) => <Popover.Trigger {...props}>x</Popover.Trigger>} />;
<Tooltip.Trigger render={(props) => <Select.Trigger {...props}>x</Select.Trigger>} />;
<Tooltip.Trigger render={(props) => <Combobox.Trigger {...props}>x</Combobox.Trigger>} />;

// And the other way: each trigger's `render` props on a Button or a Toggle.
<Menu.Trigger render={(props) => <Button {...props}>x</Button>} />;
<Menu.Trigger render={(props) => <Toggle {...props}>x</Toggle>} />;
<Popover.Trigger render={(props) => <Button {...props}>x</Button>} />;
<Popover.Trigger render={(props) => <Toggle {...props}>x</Toggle>} />;
<Select.Trigger render={(props) => <Button {...props}>x</Button>} />;
<Select.Trigger render={(props) => <Toggle {...props}>x</Toggle>} />;
<Combobox.Trigger render={(props) => <Button {...props}>x</Button>} />;
<Combobox.Trigger render={(props) => <Toggle {...props}>x</Toggle>} />;

// `false` removes an attribute on a part, as on a native element.
<Button id={false} style={false} class={false}>
  x
</Button>;
