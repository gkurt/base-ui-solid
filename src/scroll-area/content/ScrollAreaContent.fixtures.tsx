// Solid-only: server-rendered components for ScrollAreaContent.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import type { JSX } from '@solidjs/web';
import { ScrollArea } from '..';

const maskImage =
  'linear-gradient(to bottom, transparent 0, ' +
  'black min(40px, var(--scroll-area-overflow-y-start, 0px)), ' +
  'black calc(100% - min(40px, var(--scroll-area-overflow-y-end, 40px))), transparent 100%)';

function Area(props: { testId: string; children?: JSX.Element }) {
  return (
    <ScrollArea.Root>
      <ScrollArea.Viewport data-testid={props.testId} style={{ 'mask-image': maskImage }}>
        <ScrollArea.Content>{props.children}</ScrollArea.Content>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
}

export function NestedMaskedAreas() {
  return (
    <Area testId="outer">
      <Area testId="inner" />
    </Area>
  );
}
