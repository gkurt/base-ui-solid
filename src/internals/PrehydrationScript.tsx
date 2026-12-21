// Port of packages/react/src/internals/PrehydrationScript.tsx
// Solid:
// - Upstream keeps the script body out of client bundles with a `#prehydration/*` subpath import
//   whose `browser` condition is an empty stub. Here callers pass `isServer ? script : ''`, which
//   client builds (where `isServer` is the constant `false`) drop.
// - While hydrating, the client renders the `<script>` too, so it claims the server's element;
//   Solid doesn't write `innerHTML` while hydrating, so the server's (already executed) body
//   stays. Once hydration is over the element is removed, as upstream unmounts it.
import { Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useIsHydrating } from '../utils/useIsHydrating';
import { useCSPContext } from './csp-context/CSPContext';

/**
 * Renders an inline script that runs before Solid hydrates, used by components that need to
 * position server-rendered content ahead of hydration (e.g. `Tabs.Indicator`, `Slider.Thumb`).
 *
 * Render this only when the script should be emitted (gate `renderBeforeHydration` and any
 * structural conditions at the call site).
 */
export function PrehydrationScript(props: PrehydrationScript.Props): JSX.Element {
  const csp = useCSPContext();
  const isHydrating = useIsHydrating();

  return (
    <Show when={isHydrating()}>
      <script nonce={csp.nonce} innerHTML={props.script} />
    </Show>
  );
}

export namespace PrehydrationScript {
  export interface Props {
    /**
     * The script source: `isServer ? script : ''`, so client bundles leave it out.
     */
    script: string;
  }
}
