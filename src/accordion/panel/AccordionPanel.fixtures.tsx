// Solid-only: server-rendered components for AccordionPanel.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Accordion } from '..';

export function OpenAnimatedAccordionPanel() {
  return (
    <>
      <style>{`
        @keyframes panel-slide-down {
          from {
            height: 0;
          }

          to {
            height: var(--accordion-panel-height);
          }
        }
      `}</style>

      <Accordion.Root defaultValue={[0]}>
        <Accordion.Item value={0}>
          <Accordion.Header>
            <Accordion.Trigger>Trigger</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel
            data-testid="panel"
            style={{
              'animation-duration': '100ms',
              'animation-name': 'panel-slide-down',
              'animation-timing-function': 'linear',
            }}
          >
            This is panel content
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    </>
  );
}
