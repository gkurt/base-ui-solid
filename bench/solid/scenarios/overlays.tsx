import { For } from 'solid-js';
import { Dialog } from '../../../src/dialog';
import { Menu } from '../../../src/menu';
import { Popover } from '../../../src/popover';
import { Switch } from '../../../src/switch';
import { Accordion } from '../../../src/accordion';
import { Field } from '../../../src/field';
import { Input } from '../../../src/input';
import { ACCORDION_ITEMS, DIALOG_PREFS, MENU_ITEMS } from '../../shared/data';

function SubmenuItems(props: { prefix: string }) {
  return (
    <For each={MENU_ITEMS}>
      {(m) => (
        <Menu.Item class="item">
          {props.prefix} {m}
        </Menu.Item>
      )}
    </For>
  );
}

export function OverlaysScenario() {
  return (
    <div class="overlays">
      <Dialog.Root>
        <Dialog.Trigger class="btn" id="open-dialog">
          Preferences
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Backdrop class="backdrop" />
          <Dialog.Popup class="dialog">
            <Dialog.Title>Notification preferences</Dialog.Title>
            <Dialog.Description class="muted">Choose what we email you about.</Dialog.Description>
            <Field.Root class="field">
              <Field.Label class="label">Email</Field.Label>
              <Input class="input" defaultValue="ada@example.com" />
            </Field.Root>
            <For each={DIALOG_PREFS}>
              {(p, i) => (
                <label class="pref">
                  {p}
                  <Switch.Root class="switch" defaultChecked={i() % 2 === 0}>
                    <Switch.Thumb class="thumb" />
                  </Switch.Root>
                </label>
              )}
            </For>
            <Dialog.Close class="btn">Done</Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <Menu.Root>
        <Menu.Trigger class="btn" id="open-menu">
          Actions
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner class="positioner" sideOffset={4}>
            <Menu.Popup class="popup">
              <For each={['Share', 'Move', 'Export']}>
                {(label) => (
                  <Menu.SubmenuRoot>
                    <Menu.SubmenuTrigger class="item">{label} ›</Menu.SubmenuTrigger>
                    <Menu.Portal>
                      <Menu.Positioner class="positioner" alignOffset={-4}>
                        <Menu.Popup class="popup">
                          <SubmenuItems prefix={label} />
                        </Menu.Popup>
                      </Menu.Positioner>
                    </Menu.Portal>
                  </Menu.SubmenuRoot>
                )}
              </For>
              <Menu.Separator class="sep" />
              <SubmenuItems prefix="Run" />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <Popover.Root>
        <Popover.Trigger class="btn" id="open-popover">
          Details
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner class="positioner" sideOffset={6}>
            <Popover.Popup class="popup">
              <Popover.Title>Details</Popover.Title>
              <Popover.Description class="muted">Some details about this workspace.</Popover.Description>
              <Popover.Close class="btn">Close</Popover.Close>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      <Accordion.Root class="accordion">
        <For each={ACCORDION_ITEMS}>
          {(it) => (
            <Accordion.Item value={it.value}>
              <Accordion.Header>
                <Accordion.Trigger class="acc-trigger" data-acc={it.value}>
                  {it.title}
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Panel class="acc-panel" data-acc-panel={it.value}>
                The answer to {it.title.toLowerCase()} is in the docs.
              </Accordion.Panel>
            </Accordion.Item>
          )}
        </For>
      </Accordion.Root>
    </div>
  );
}
