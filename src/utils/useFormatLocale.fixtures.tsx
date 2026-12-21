// Solid-only: server-rendered components for useFormatLocale.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { useFormatLocale } from './useFormatLocale';

export function FormatLocaleProbe(props: { locale?: string }) {
  const formatLocale = useFormatLocale(() => props.locale);
  return <span data-testid="locale">{String(formatLocale())}</span>;
}
