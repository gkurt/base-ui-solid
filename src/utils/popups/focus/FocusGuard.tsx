// Port of packages/react/src/utils/popups/focus/FocusGuard.tsx
//
// Solid: a plain component (`ref` is a prop, spread with the other props). The layout effect that
// sets the VoiceOver role becomes `onSettled`.
import { onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { platform } from '../../../base-utils/platform';
import { visuallyHidden } from '../../../base-utils/visuallyHidden';
import { signal } from '../../../base-utils/signal';

/**
 * @internal
 */
export function FocusGuard(props: JSX.HTMLAttributes<HTMLSpanElement>) {
  const [role, setRole] = signal<'button' | undefined>(undefined);

  onSettled(() => {
    // Unlike NVDA and JAWS, VoiceOver's virtual cursor triggers `onFocus` as
    // it moves — but only on focusable/role-button elements through WebKit's
    // NSAccessibility path. Setting `role="button"` lets the focus trap catch
    // the cursor.
    if (platform.screenReader.voiceOver && platform.engine.webkit) {
      setRole('button');
    }
  });

  return (
    <span
      {...props}
      style={visuallyHidden}
      aria-hidden={role() ? undefined : "true"}
      tabindex={0}
      // Role is only for VoiceOver
      role={role()}
      data-base-ui-focus-guard=""
    />
  );
}
