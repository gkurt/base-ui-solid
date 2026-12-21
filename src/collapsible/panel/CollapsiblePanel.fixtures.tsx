// Solid-only: server-rendered components for CollapsiblePanel.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Collapsible } from '..';

const PANEL_CONTENT = 'This is panel content';

const KEYFRAMES = `
  @keyframes panel-slide-down {
    from {
      height: 0;
    }

    to {
      height: var(--collapsible-panel-height);
    }
  }
`;

export function OpenAnimatedPanel(props: { inlineStyle: boolean }) {
  return (
    <>
      <style>
        {props.inlineStyle
          ? KEYFRAMES
          : `${KEYFRAMES}
            .animation-test-panel[data-open] {
              animation: panel-slide-down 100ms linear;
            }`}
      </style>

      <Collapsible.Root defaultOpen>
        <Collapsible.Trigger>Trigger</Collapsible.Trigger>
        {props.inlineStyle ? (
          <Collapsible.Panel
            data-testid="panel"
            style={{
              'animation-duration': '100ms',
              'animation-name': 'panel-slide-down',
              'animation-timing-function': 'linear',
            }}
          >
            {PANEL_CONTENT}
          </Collapsible.Panel>
        ) : (
          <Collapsible.Panel class="animation-test-panel" data-testid="panel">
            {PANEL_CONTENT}
          </Collapsible.Panel>
        )}
      </Collapsible.Root>
    </>
  );
}
