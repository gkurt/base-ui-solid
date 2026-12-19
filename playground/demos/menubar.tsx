import { createSignal, For } from 'solid-js';
import { Menubar } from '../../src/menubar';
import { Menu } from '../../src/menu';
import './menus.css';
import './context-menu.css';

const menus = [
  { label: 'File', items: ['New', 'Open…', 'Save'] },
  { label: 'Edit', items: ['Undo', 'Redo', 'Cut', 'Copy', 'Paste'] },
  { label: 'View', items: ['Zoom in', 'Zoom out'] },
];

function MenubarDemo() {
  const [last, setLast] = createSignal('—');
  return (
    <div class="mx-row">
      <Menubar class="mb-bar">
        <For each={menus}>
          {(menu) => (
            <Menu.Root>
              <Menu.Trigger class="mb-trigger">{menu.label}</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner sideOffset={6}>
                  <Menu.Popup class="mx-popup">
                    <For each={menu.items}>
                      {(item) => (
                        <Menu.Item class="mx-item" onClick={() => setLast(`${menu.label} › ${item}`)}>
                          {item}
                        </Menu.Item>
                      )}
                    </For>
                    {menu.label === 'File' && (
                      <Menu.SubmenuRoot>
                        <Menu.SubmenuTrigger class="mx-item mx-submenu-trigger">
                          Share
                        </Menu.SubmenuTrigger>
                        <Menu.Portal>
                          <Menu.Positioner>
                            <Menu.Popup class="mx-popup">
                              <Menu.Item class="mx-item" onClick={() => setLast('Share › Email')}>
                                Email
                              </Menu.Item>
                              <Menu.Item class="mx-item" onClick={() => setLast('Share › Link')}>
                                Copy link
                              </Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.SubmenuRoot>
                    )}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
        </For>
      </Menubar>
      <span class="mx-note">Last action: {last()}</span>
    </div>
  );
}

export default [{ title: 'Menubar', render: () => <MenubarDemo /> }];
