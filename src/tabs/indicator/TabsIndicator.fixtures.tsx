// Solid-only: server-rendered components for TabsIndicator.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Tabs } from '..';
import { CSPProvider } from '../../csp-provider';

export function IndicatorBeforeHydration(props: { nonce?: string }) {
  // A function, so the parts are created under the provider.
  const tabs = () => (
    <Tabs.Root value={1}>
      <Tabs.List>
        <Tabs.Tab value={1}>One</Tabs.Tab>
        <Tabs.Indicator renderBeforeHydration />
      </Tabs.List>
    </Tabs.Root>
  );
  return props.nonce ? <CSPProvider nonce={props.nonce}>{tabs()}</CSPProvider> : tabs();
}
