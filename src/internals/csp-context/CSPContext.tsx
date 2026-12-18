// Port of packages/react/src/internals/csp-context/CSPContext.tsx
import { createContext, useContext } from 'solid-js';

export interface CSPContextValue {
  nonce?: string | undefined;
  disableStyleElements?: boolean | undefined;
}

// Solid: reading a context created with an `undefined` default throws outside a provider, so the
// default is `null` (upstream: `undefined`).
export const CSPContext = createContext<CSPContextValue | null>(null);

const DEFAULT_CSP_CONTEXT_VALUE: CSPContextValue = {
  disableStyleElements: false,
};

// Solid: the provider passes an object with getters, so reads of its fields stay live.
export function useCSPContext(): CSPContextValue {
  return useContext(CSPContext) ?? DEFAULT_CSP_CONTEXT_VALUE;
}
