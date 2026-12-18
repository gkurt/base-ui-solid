// Port of packages/react/src/internals/direction-context/DirectionContext.tsx
import { createContext, useContext, type Accessor } from 'solid-js';

export type TextDirection = 'ltr' | 'rtl';

export type DirectionContext = {
  direction: TextDirection;
};

// Solid: reading a context created with an `undefined` default throws outside a provider, so the
// default is `null` (upstream: `undefined`).
export const DirectionContext = createContext<DirectionContext | null>(null);

/**
 * Solid: returns an accessor. The provider's `direction` is a getter, so the accessor follows it.
 */
export function useDirection(): Accessor<TextDirection> {
  const context = useContext(DirectionContext) ?? undefined;

  return () => context?.direction ?? 'ltr';
}
