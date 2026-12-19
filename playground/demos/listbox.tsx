import { For, createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { ListboxPreview as Listbox } from '../../src/listbox';
import './listbox.css';

const fruits = ['Apple', 'Banana', 'Blueberry', 'Cherry', 'Grape', 'Mango', 'Orange', 'Peach'];

function SingleDemo() {
  const [value, setValue] = createSignal<string | null>('Banana');
  const [highlighted, setHighlighted] = createSignal<string | null | undefined>(undefined);
  return (
    <div class="listbox-demo">
      <Listbox.Root
        value={value()}
        onValueChange={(next) => setValue(next)}
        onItemHighlighted={(item) => setHighlighted(item)}
      >
        <Listbox.Label class="listbox-label">Fruit</Listbox.Label>
        <Listbox.List class="listbox-list">
          <For each={fruits}>
            {(fruit) => (
              <Listbox.Item class="listbox-item" value={fruit} disabled={fruit === 'Grape'}>
                <Listbox.ItemIndicator class="listbox-indicator">✓</Listbox.ItemIndicator>
                {fruit}
              </Listbox.Item>
            )}
          </For>
        </Listbox.List>
      </Listbox.Root>
      <p class="listbox-status">
        Selected: {value() ?? 'none'} · Highlighted: {highlighted() ?? 'none'}
      </p>
    </div>
  );
}

function MultipleDemo(props: { multiple: true | 'opt-in' }) {
  const [value, setValue] = createSignal<string[]>(['Cherry']);
  return (
    <div class="listbox-demo">
      <Listbox.Root multiple={props.multiple} value={value()} onValueChange={(next) => setValue(next)}>
        <Listbox.Label class="listbox-label">
          {props.multiple === true ? 'Toppings (multiple)' : 'Toppings (opt-in)'}
        </Listbox.Label>
        <Listbox.List class="listbox-list">
          <Listbox.Group class="listbox-group">
            <Listbox.GroupLabel class="listbox-group-label">Fruit</Listbox.GroupLabel>
            <For each={['Banana', 'Cherry', 'Strawberry']}>
              {(item) => (
                <Listbox.Item class="listbox-item" value={item}>
                  <Listbox.ItemIndicator class="listbox-indicator" keepMounted>
                    ✓
                  </Listbox.ItemIndicator>
                  {item}
                </Listbox.Item>
              )}
            </For>
          </Listbox.Group>
          <Listbox.Group class="listbox-group">
            <Listbox.GroupLabel class="listbox-group-label">Nuts</Listbox.GroupLabel>
            <For each={['Almond', 'Hazelnut', 'Pistachio']}>
              {(item) => (
                <Listbox.Item class="listbox-item" value={item}>
                  <Listbox.ItemIndicator class="listbox-indicator" keepMounted>
                    ✓
                  </Listbox.ItemIndicator>
                  {item}
                </Listbox.Item>
              )}
            </For>
          </Listbox.Group>
        </Listbox.List>
      </Listbox.Root>
      <p class="listbox-status">Selected: {value().join(', ') || 'none'}</p>
    </div>
  );
}

function HorizontalDemo() {
  return (
    <Listbox.Root orientation="horizontal" defaultValue="M" activateOnFocus>
      <Listbox.Label class="listbox-label">Size (horizontal, selects on focus)</Listbox.Label>
      <Listbox.List class="listbox-list listbox-list-horizontal">
        <For each={['XS', 'S', 'M', 'L', 'XL']}>
          {(size) => (
            <Listbox.Item class="listbox-item" value={size}>
              {size}
            </Listbox.Item>
          )}
        </For>
      </Listbox.List>
    </Listbox.Root>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  {
    title: 'Listbox',
    render: () => (
      <>
        <SingleDemo />
        <MultipleDemo multiple />
        <MultipleDemo multiple="opt-in" />
      </>
    ),
  },
  { title: 'Listbox (horizontal)', render: () => <HorizontalDemo /> },
  {
    title: 'Listbox (disabled)',
    render: () => (
      <Listbox.Root disabled defaultValue="b">
        <Listbox.Label class="listbox-label">Disabled</Listbox.Label>
        <Listbox.List class="listbox-list">
          <Listbox.Item class="listbox-item" value="a">
            Alpha
          </Listbox.Item>
          <Listbox.Item class="listbox-item" value="b">
            Beta
          </Listbox.Item>
        </Listbox.List>
      </Listbox.Root>
    ),
  },
];

export default demos;
