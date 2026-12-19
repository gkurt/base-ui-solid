import type { JSX } from '@solidjs/web';
import { NavigationMenu } from '../../src/navigation-menu';
import './navigation-menu.css';

const ChevronDown = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="M1 3.5L5 7.5L9 3.5" stroke="currentColor" stroke-width="1.5" />
  </svg>
);

const overviewLinks = [
  { href: '#quick-start', title: 'Quick Start', description: 'Install and assemble your first component.' },
  { href: '#accessibility', title: 'Accessibility', description: 'Learn how we build accessible components.' },
  { href: '#releases', title: 'Releases', description: 'See what’s new in the latest Base UI versions.' },
  { href: '#about', title: 'About', description: 'Learn more about Base UI and our mission.' },
];

const handbookLinks = [
  { href: '#styling', title: 'Styling', description: 'Base UI components can be styled with plain CSS.' },
  { href: '#animation', title: 'Animation', description: 'Animate with CSS transitions or JS libraries.' },
  { href: '#composition', title: 'Composition', description: 'Replace and compose with your own components.' },
];

function LinkList(props: { links: typeof overviewLinks; wide?: boolean }) {
  return (
    <ul class={props.wide ? 'nm-grid nm-grid-wide' : 'nm-grid'}>
      {props.links.map((item) => (
        <li>
          <NavigationMenu.Link class="nm-link-card" href={item.href} closeOnClick>
            <h4 class="nm-link-title">{item.title}</h4>
            <p class="nm-link-description">{item.description}</p>
          </NavigationMenu.Link>
        </li>
      ))}
    </ul>
  );
}

function NavigationMenuDemo() {
  return (
    <NavigationMenu.Root class="nm-root">
      <NavigationMenu.List class="nm-list">
        <NavigationMenu.Item>
          <NavigationMenu.Trigger class="nm-trigger">
            Overview
            <NavigationMenu.Icon class="nm-icon">
              <ChevronDown />
            </NavigationMenu.Icon>
          </NavigationMenu.Trigger>
          <NavigationMenu.Content class="nm-content">
            <LinkList links={overviewLinks} wide />
          </NavigationMenu.Content>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Trigger class="nm-trigger">
            Handbook
            <NavigationMenu.Icon class="nm-icon">
              <ChevronDown />
            </NavigationMenu.Icon>
          </NavigationMenu.Trigger>
          <NavigationMenu.Content class="nm-content">
            <LinkList links={handbookLinks} />
          </NavigationMenu.Content>
        </NavigationMenu.Item>

        <NavigationMenu.Item>
          <NavigationMenu.Link class="nm-trigger" href="#github">
            GitHub
          </NavigationMenu.Link>
        </NavigationMenu.Item>
      </NavigationMenu.List>

      <NavigationMenu.Portal>
        <NavigationMenu.Positioner
          class="nm-positioner"
          sideOffset={10}
          collisionPadding={{ top: 5, bottom: 5, left: 20, right: 20 }}
        >
          <NavigationMenu.Popup class="nm-popup">
            <NavigationMenu.Arrow class="nm-arrow" />
            <NavigationMenu.Viewport class="nm-viewport" />
          </NavigationMenu.Popup>
        </NavigationMenu.Positioner>
      </NavigationMenu.Portal>
    </NavigationMenu.Root>
  );
}

export default [
  { title: 'Navigation Menu', render: () => <NavigationMenuDemo /> },
] satisfies { title: string; render: () => JSX.Element }[];
