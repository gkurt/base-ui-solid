import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Collapsible } from '../../src/collapsible';
import { Separator } from '../../src/separator';
import { Switch } from '../../src/switch';
import { Toggle } from '../../src/toggle';
import './basics.css';

function SwitchDemo() {
  const [on, setOn] = createSignal(true);
  return (
    <>
      <label style={{ display: 'flex', gap: '8px', 'align-items': 'center' }}>
        <Switch.Root class="switch" defaultChecked>
          <Switch.Thumb class="switch-thumb" />
        </Switch.Root>
        Uncontrolled
      </label>
      <label style={{ display: 'flex', gap: '8px', 'align-items': 'center' }}>
        <Switch.Root class="switch" checked={on()} onCheckedChange={setOn}>
          <Switch.Thumb class="switch-thumb" />
        </Switch.Root>
        Controlled: {on() ? 'on' : 'off'}
      </label>
      <Switch.Root class="switch" disabled>
        <Switch.Thumb class="switch-thumb" />
      </Switch.Root>
    </>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Switch', render: () => <SwitchDemo /> },
  {
    title: 'Toggle',
    render: () => (
      <>
        <Toggle class="btn toggle" aria-label="Bold">
          <b>B</b>
        </Toggle>
        <Toggle class="btn toggle" defaultPressed aria-label="Italic">
          <i>I</i>
        </Toggle>
        <Toggle
          class="btn toggle"
          render={(props, state) => (
            <button {...props}>{state.pressed ? '★ Favorited' : '☆ Favorite'}</button>
          )}
        />
      </>
    ),
  },
  {
    title: 'Separator',
    render: () => (
      <div style={{ display: 'flex', gap: '12px', 'align-items': 'center', height: '24px' }}>
        <span>Home</span>
        <Separator class="sep" orientation="vertical" />
        <span>Docs</span>
        <Separator class="sep" orientation="vertical" />
        <span>Blog</span>
      </div>
    ),
  },
  {
    title: 'Collapsible',
    render: () => (
      <Collapsible.Root class="collapsible">
        <Collapsible.Trigger class="btn">
          <span class="trigger-icon">▸</span> Recovery keys
        </Collapsible.Trigger>
        <Collapsible.Panel class="collapsible-panel">
          <div>
            alien-bean-pasta
            <br />
            wild-irish-burrito
            <br />
            horse-battery-staple
          </div>
        </Collapsible.Panel>
      </Collapsible.Root>
    ),
  },
];
export default demos;
