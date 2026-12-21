// Solid-only: server-rendered components for ProgressValue.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Loading } from 'solid-js';
import { Progress } from '..';

// Options no other test here formats with; see `mockRuntimeLocale`.
export function FormattedProgressValue(props: { suspense: boolean }) {
  const value = () => <Progress.Value data-testid="value" />;
  return (
    <Progress.Root value={1234.5} max={2000} format={{ maximumFractionDigits: 1 }}>
      {props.suspense ? <Loading fallback={null}>{value()}</Loading> : value()}
    </Progress.Root>
  );
}
