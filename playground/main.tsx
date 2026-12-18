import { For, createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render } from '@solidjs/web';
import './styles.css';

type Demo = { title: string; render: () => JSX.Element };
const modules = import.meta.glob<{ default: Demo[] }>('./demos/*.tsx', { eager: true });
const order = ['basics', 'forms', 'layout', 'overlays', 'menus'];
const groups = Object.entries(modules)
  .map(([path, mod]) => ({ name: path.replace('./demos/', '').replace('.tsx', ''), demos: mod.default ?? [] }))
  .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));

function App() {
  const [filter, setFilter] = createSignal('');
  const visible = (d: Demo) => d.title.toLowerCase().includes(filter().toLowerCase());
  return (
    <div class="shell">
      <aside class="nav">
        <h1>
          Base UI <span>× Solid</span>
        </h1>
        <input class="search" placeholder="Filter…" onInput={(e) => setFilter(e.currentTarget.value)} />
        <For each={groups}>
          {(g) => (
            <nav>
              <h2>{g.name}</h2>
              <For each={g.demos.filter(visible)}>
                {(d) => <a href={`#${slug(d.title)}`}>{d.title}</a>}
              </For>
            </nav>
          )}
        </For>
      </aside>
      <main>
        <For each={groups}>
          {(g) => (
            <For each={g.demos}>
              {(d) => (
                <section id={slug(d.title)} class="demo" hidden={!visible(d)}>
                  <h3>{d.title}</h3>
                  <div class="stage">{d.render()}</div>
                </section>
              )}
            </For>
          )}
        </For>
      </main>
    </div>
  );
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

render(() => <App />, document.getElementById('root')!);
