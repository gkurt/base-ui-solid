import * as React from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Menu } from '@base-ui/react/menu';
import { Popover } from '@base-ui/react/popover';
import { Switch } from '@base-ui/react/switch';
import { Accordion } from '@base-ui/react/accordion';
import { Field } from '@base-ui/react/field';
import { Input } from '@base-ui/react/input';
import { ACCORDION_ITEMS, DIALOG_PREFS, MENU_ITEMS } from '../../shared/data';

function SubmenuItems({ prefix }: { prefix: string }) {
  return (
    <>
      {MENU_ITEMS.map((m) => (
        <Menu.Item key={m} className="item">
          {prefix} {m}
        </Menu.Item>
      ))}
    </>
  );
}

export function OverlaysScenario() {
  return (
    <div className="overlays">
      <Dialog.Root>
        <Dialog.Trigger className="btn" id="open-dialog">
          Preferences
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Backdrop className="backdrop" />
          <Dialog.Popup className="dialog">
            <Dialog.Title>Notification preferences</Dialog.Title>
            <Dialog.Description className="muted">Choose what we email you about.</Dialog.Description>
            <Field.Root className="field">
              <Field.Label className="label">Email</Field.Label>
              <Input className="input" defaultValue="ada@example.com" />
            </Field.Root>
            {DIALOG_PREFS.map((p, i) => (
              <label key={p} className="pref">
                {p}
                <Switch.Root className="switch" defaultChecked={i % 2 === 0}>
                  <Switch.Thumb className="thumb" />
                </Switch.Root>
              </label>
            ))}
            <Dialog.Close className="btn">Done</Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>

      <Menu.Root>
        <Menu.Trigger className="btn" id="open-menu">
          Actions
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="positioner" sideOffset={4}>
            <Menu.Popup className="popup">
              {['Share', 'Move', 'Export'].map((label) => (
                <Menu.SubmenuRoot key={label}>
                  <Menu.SubmenuTrigger className="item">{label} ›</Menu.SubmenuTrigger>
                  <Menu.Portal>
                    <Menu.Positioner className="positioner" alignOffset={-4}>
                      <Menu.Popup className="popup">
                        <SubmenuItems prefix={label} />
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.SubmenuRoot>
              ))}
              <Menu.Separator className="sep" />
              <SubmenuItems prefix="Run" />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <Popover.Root>
        <Popover.Trigger className="btn" id="open-popover">
          Details
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner className="positioner" sideOffset={6}>
            <Popover.Popup className="popup">
              <Popover.Title>Details</Popover.Title>
              <Popover.Description className="muted">Some details about this workspace.</Popover.Description>
              <Popover.Close className="btn">Close</Popover.Close>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      <Accordion.Root className="accordion">
        {ACCORDION_ITEMS.map((it) => (
          <Accordion.Item key={it.value} value={it.value}>
            <Accordion.Header>
              <Accordion.Trigger className="acc-trigger" data-acc={it.value}>
                {it.title}
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel className="acc-panel" data-acc-panel={it.value}>
              The answer to {it.title.toLowerCase()} is in the docs.
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion.Root>
    </div>
  );
}
