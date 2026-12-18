import { createSignal, For, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Accordion } from '../../src/accordion';
import { Avatar } from '../../src/avatar';
import { Meter } from '../../src/meter';
import { Progress } from '../../src/progress';
import { ScrollArea } from '../../src/scroll-area';
import { Tabs } from '../../src/tabs';
import { Toolbar } from '../../src/toolbar';
import './layout.css';

function AccordionDemo() {
  const items = [
    { value: 'what', q: 'What is Base UI?', a: 'A library of unstyled UI components for building accessible interfaces.' },
    { value: 'solid', q: 'Why port it to Solid?', a: 'Fine-grained reactivity maps neatly onto state getters and data attributes.' },
    { value: 'style', q: 'How do I style it?', a: 'Target data attributes like [data-open] or pass a class function of state.' },
  ];
  return (
    <Accordion.Root class="l-accordion" defaultValue={['what']}>
      <For each={items}>
        {(item) => (
          <Accordion.Item value={item.value} class="l-accordion-item">
            <Accordion.Header class="l-accordion-header">
              <Accordion.Trigger class="l-accordion-trigger">
                {item.q}
                <span class="l-chevron" aria-hidden="true">
                  ▸
                </span>
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel class="l-accordion-panel">
              <div class="l-accordion-content">{item.a}</div>
            </Accordion.Panel>
          </Accordion.Item>
        )}
      </For>
    </Accordion.Root>
  );
}

function TabsDemo() {
  return (
    <Tabs.Root class="l-tabs" defaultValue="overview">
      <Tabs.List class="l-tabs-list">
        <Tabs.Tab class="l-tab" value="overview">
          Overview
        </Tabs.Tab>
        <Tabs.Tab class="l-tab" value="projects">
          Projects
        </Tabs.Tab>
        <Tabs.Tab class="l-tab" value="account">
          Account
        </Tabs.Tab>
        <Tabs.Tab class="l-tab" value="disabled" disabled>
          Disabled
        </Tabs.Tab>
        <Tabs.Indicator class="l-tab-indicator" />
      </Tabs.List>
      <Tabs.Panel class="l-tab-panel" value="overview">
        Overview panel — the indicator slides using --active-tab-left/width.
      </Tabs.Panel>
      <Tabs.Panel class="l-tab-panel" value="projects">
        Projects panel
      </Tabs.Panel>
      <Tabs.Panel class="l-tab-panel" value="account">
        Account panel
      </Tabs.Panel>
    </Tabs.Root>
  );
}

function ProgressDemo() {
  const [value, setValue] = createSignal<number | null>(20);
  onSettled(() => {
    const t = setInterval(() => setValue((v) => (v == null ? 0 : v >= 100 ? null : Math.min(100, v + 10))), 700);
    return () => clearInterval(t);
  });
  return (
    <Progress.Root class="l-progress" value={value()}>
      <div class="l-row">
        <Progress.Label class="l-label">Export data</Progress.Label>
        <Progress.Value class="l-value">{(formatted: string | null) => formatted ?? 'waiting…'}</Progress.Value>
      </div>
      <Progress.Track class="l-track">
        <Progress.Indicator class="l-indicator" />
      </Progress.Track>
    </Progress.Root>
  );
}

function MeterDemo() {
  return (
    <Meter.Root class="l-progress" value={24} max={64} format={{ style: 'unit', unit: 'gigabyte' }}>
      <div class="l-row">
        <Meter.Label class="l-label">Storage used</Meter.Label>
        <Meter.Value class="l-value" />
      </div>
      <Meter.Track class="l-track">
        <Meter.Indicator class="l-indicator" />
      </Meter.Track>
    </Meter.Root>
  );
}

function AvatarDemo() {
  return (
    <div class="l-row l-gap">
      <Avatar.Root class="l-avatar">
        <Avatar.Image
          class="l-avatar-image"
          src="https://images.unsplash.com/photo-1543610892-0b1f7e6d8ac1?w=128&h=128&dpr=2&q=80"
          alt="Profile"
        />
        <Avatar.Fallback class="l-avatar-fallback">LT</Avatar.Fallback>
      </Avatar.Root>
      <Avatar.Root class="l-avatar">
        <Avatar.Image class="l-avatar-image" src="/does-not-exist.png" />
        <Avatar.Fallback class="l-avatar-fallback" delay={300}>
          AB
        </Avatar.Fallback>
      </Avatar.Root>
    </div>
  );
}

function ToolbarDemo() {
  return (
    <Toolbar.Root class="l-toolbar">
      <Toolbar.Group class="l-toolbar-group">
        <Toolbar.Button class="l-toolbar-button">Bold</Toolbar.Button>
        <Toolbar.Button class="l-toolbar-button">Italic</Toolbar.Button>
        <Toolbar.Button class="l-toolbar-button" disabled>
          Strike
        </Toolbar.Button>
      </Toolbar.Group>
      <Toolbar.Separator class="l-toolbar-separator" />
      <Toolbar.Link class="l-toolbar-link" href="#">
        Edited 51m ago
      </Toolbar.Link>
      <Toolbar.Separator class="l-toolbar-separator" />
      <Toolbar.Input class="l-toolbar-input" placeholder="Search…" />
    </Toolbar.Root>
  );
}

function ScrollAreaDemo() {
  return (
    <ScrollArea.Root class="l-scroll">
      <ScrollArea.Viewport class="l-scroll-viewport">
        <ScrollArea.Content class="l-scroll-content">
          <For each={Array.from({ length: 12 })} keyed={false}>
            {(_, i) => (
              <p>
                Paragraph {i + 1}. Vernacular architecture is building done outside any academic tradition, and
                without professional guidance.
              </p>
            )}
          </For>
        </ScrollArea.Content>
      </ScrollArea.Viewport>
      <ScrollArea.Scrollbar class="l-scrollbar">
        <ScrollArea.Thumb class="l-thumb" />
      </ScrollArea.Scrollbar>
    </ScrollArea.Root>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Accordion', render: () => <AccordionDemo /> },
  { title: 'Tabs', render: () => <TabsDemo /> },
  { title: 'Progress', render: () => <ProgressDemo /> },
  { title: 'Meter', render: () => <MeterDemo /> },
  { title: 'Avatar', render: () => <AvatarDemo /> },
  { title: 'Toolbar', render: () => <ToolbarDemo /> },
  { title: 'Scroll Area', render: () => <ScrollAreaDemo /> },
];

export default demos;
