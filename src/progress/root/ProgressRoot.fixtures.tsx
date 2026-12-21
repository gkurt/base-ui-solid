// Solid-only: server-rendered components for ProgressRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Progress } from '..';

// Options no other test here formats with; see `mockRuntimeLocale`.
export function FormattedProgress() {
  return <Progress.Root value={1234.5} max={2000} format={{ maximumFractionDigits: 1 }} />;
}
