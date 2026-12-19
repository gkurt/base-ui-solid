import { createSignal } from 'solid-js';
import { ContextMenu } from '../../src/context-menu';
import './menus.css';
import './context-menu.css';

function ContextMenuDemo() {
  const [last, setLast] = createSignal('—');
  return (
    <div class="mx-row">
      <ContextMenu.Root>
        <ContextMenu.Trigger class="cm-area">Right click here</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Positioner>
            <ContextMenu.Popup class="mx-popup">
              <ContextMenu.Item class="mx-item" onClick={() => setLast('Back')}>
                Back
              </ContextMenu.Item>
              <ContextMenu.Item class="mx-item" onClick={() => setLast('Forward')} disabled>
                Forward
              </ContextMenu.Item>
              <ContextMenu.Item class="mx-item" onClick={() => setLast('Reload')}>
                Reload
              </ContextMenu.Item>
              <ContextMenu.Separator class="mx-separator" />
              <ContextMenu.SubmenuRoot>
                <ContextMenu.SubmenuTrigger class="mx-item mx-submenu-trigger">
                  More tools
                </ContextMenu.SubmenuTrigger>
                <ContextMenu.Portal>
                  <ContextMenu.Positioner>
                    <ContextMenu.Popup class="mx-popup">
                      <ContextMenu.Item class="mx-item" onClick={() => setLast('Save page')}>
                        Save page
                      </ContextMenu.Item>
                      <ContextMenu.Item class="mx-item" onClick={() => setLast('Inspect')}>
                        Inspect
                      </ContextMenu.Item>
                    </ContextMenu.Popup>
                  </ContextMenu.Positioner>
                </ContextMenu.Portal>
              </ContextMenu.SubmenuRoot>
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      <span class="mx-note">Last action: {last()}</span>
    </div>
  );
}

export default [{ title: 'Context Menu', render: () => <ContextMenuDemo /> }];
