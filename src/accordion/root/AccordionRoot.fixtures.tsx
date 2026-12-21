// Solid-only: server-rendered components for AccordionRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Accordion } from '..';

export function OpenAccordion() {
  return (
    <Accordion.Root defaultValue={[0]}>
      <Accordion.Item value={0}>
        <Accordion.Header>
          <Accordion.Trigger>Trigger 1</Accordion.Trigger>
        </Accordion.Header>
        <Accordion.Panel>Panel contents 1</Accordion.Panel>
      </Accordion.Item>
    </Accordion.Root>
  );
}
