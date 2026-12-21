// Solid-only: server-rendered components for MeterValue.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Loading } from 'solid-js';
import { Meter } from '..';

// Options no other test here formats with; see `mockRuntimeLocale`.
export function FormattedMeterValue(props: { suspense: boolean }) {
  const value = () => <Meter.Value data-testid="value" />;
  return (
    <Meter.Root value={1234.5} max={2000} format={{ maximumFractionDigits: 1 }}>
      {props.suspense ? <Loading fallback={null}>{value()}</Loading> : value()}
    </Meter.Root>
  );
}
