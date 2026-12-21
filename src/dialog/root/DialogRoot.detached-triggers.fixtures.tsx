// Solid-only: server-rendered components for DialogRoot.detached-triggers.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Dialog } from '..';

const handle = Dialog.createHandle();

export function DefaultOpenDetachedTrigger() {
  return (
    <>
      <Dialog.Root handle={handle} defaultOpen defaultTriggerId="trigger" />
      <Dialog.Trigger handle={handle} id="trigger">
        Trigger
      </Dialog.Trigger>
    </>
  );
}
