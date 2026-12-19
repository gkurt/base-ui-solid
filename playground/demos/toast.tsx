import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import { Toast } from '../../src/toast';
import './toast.css';

let count = 0;

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return (
    <For each={toasts()} keyed={(toast) => toast.id}>
      {(toast) => (
        <Toast.Root toast={toast()} class="ts-toast">
          <Toast.Content class="ts-content">
            <Toast.Title class="ts-title" />
            <Toast.Description class="ts-description" />
            <Toast.Action class="ts-action" />
            <Toast.Close class="ts-close" aria-label="Close">
              ×
            </Toast.Close>
          </Toast.Content>
        </Toast.Root>
      )}
    </For>
  );
}

function Buttons() {
  const manager = Toast.useToastManager();
  return (
    <div class="ts-row">
      <button
        type="button"
        class="ts-button"
        onClick={() => {
          count += 1;
          manager.add({ title: `Toast ${count} created`, description: 'This is a toast notification.' });
        }}
      >
        Create toast
      </button>
      <button
        type="button"
        class="ts-button"
        onClick={() => {
          const id = manager.add({
            title: 'Message archived',
            description: 'The message was moved to the archive.',
            actionProps: { children: 'Undo', onClick: () => manager.close(id) },
          });
        }}
      >
        With action
      </button>
      <button
        type="button"
        class="ts-button"
        onClick={() => {
          manager.promise(new Promise<string>((resolve) => setTimeout(() => resolve('done'), 1500)), {
            loading: 'Saving…',
            success: 'Saved',
            error: 'Could not save',
          });
        }}
      >
        Promise
      </button>
      <button
        type="button"
        class="ts-button"
        onClick={() => manager.add({ title: 'Urgent', description: 'High priority toast.', priority: 'high' })}
      >
        High priority
      </button>
    </div>
  );
}

function ToastDemo() {
  return (
    <Toast.Provider>
      <Buttons />
      <Toast.Portal>
        <Toast.Viewport class="ts-viewport">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Toast', render: () => <ToastDemo /> },
];

export default demos;
