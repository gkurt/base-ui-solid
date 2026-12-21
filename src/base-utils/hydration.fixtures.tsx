// Solid-only: server-rendered components for hydration.test.tsx (see test/ssr/ssrFixturesPlugin.ts).
import { useIsHydrated, useIsHydrating } from './hydration';

export function HydratedProbe() {
  const hydrated = useIsHydrated();
  return <span data-testid="hydrated">{hydrated() ? 'yes' : 'no'}</span>;
}

export function HydratingProbe() {
  const hydrating = useIsHydrating();
  return <span data-testid="hydrating">{hydrating() ? 'yes' : 'no'}</span>;
}
