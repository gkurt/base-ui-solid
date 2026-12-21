// Solid-only: server-rendered components for MeterRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Meter } from '..';

// Options no other test here formats with; see `mockRuntimeLocale`.
export function FormattedMeter() {
  return <Meter.Root value={1234.5} max={2000} format={{ maximumFractionDigits: 1 }} />;
}
