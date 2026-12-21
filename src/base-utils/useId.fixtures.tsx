// Solid-only: server-rendered components for useId.test.tsx (see test/ssr/ssrFixturesPlugin.ts).
import { useId } from './useId';

export function TestComponent(props: { id?: string }) {
  const id = useId(() => props.id);
  return <span data-testid="target" id={id()} />;
}
