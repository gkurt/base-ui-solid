// Port of test/e2e/TestViewer.tsx
//
// Solid: upstream flips `ready` in a passive effect to approximate `act()` having flushed the
// children's effects. The Solid equivalent is `onSettled`, which runs once the subtree has settled.
import { createSignal, onSettled } from 'solid-js';
import type { JSX } from '@solidjs/web';

function TestViewer(props: { children: JSX.Element }) {
  const [ready, setReady] = createSignal(false);
  onSettled(() => {
    setReady(true);
  });

  return (
    <div aria-busy={ready() ? 'false' : 'true'} data-testid="testcase">
      {props.children}
    </div>
  );
}

export default TestViewer;
