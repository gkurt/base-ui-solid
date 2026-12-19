// Port of packages/react/src/popover/root/PopoverRootContext.ts
// Solid: the context defaults to `null` (see PORTING.md).
import { createContext, useContext } from 'solid-js';
import type { PopoverStore } from '../store/PopoverStore';

export type PopoverRootContext<Payload = unknown> = PopoverStore<Payload>;

export const PopoverRootContext = createContext<PopoverRootContext | null>(null);

export function usePopoverRootContext(optional?: false): PopoverRootContext;
export function usePopoverRootContext(optional: true): PopoverRootContext | undefined;
export function usePopoverRootContext(optional?: boolean) {
  const context = useContext(PopoverRootContext) ?? undefined;
  if (context === undefined && !optional) {
    throw new Error(
      'PopoverRootContext is missing. Popover parts must be placed within <Popover.Root>.',
    );
  }
  return context;
}
