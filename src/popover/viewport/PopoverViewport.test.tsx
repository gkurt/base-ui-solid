// Port of packages/react/src/popover/viewport/PopoverViewport.test.tsx
//
// Solid: rewritten against `test-utils`. `viewportConformanceTests` (openOn: 'click') runs from
// `test/viewportConformanceTests.tsx` (see its header for the simulated morph transitions and the
// dropped StrictMode / fixed-positioner layout cases).
import { describe } from 'vitest';
import { For, omit } from 'solid-js';
import { render } from 'test-utils';
import { Popover } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { viewportConformanceTests } from '../../../test/viewportConformanceTests';

describe('<Popover.Viewport />', () => {
  describeConformance((props) => <Popover.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Popover.Root open>
          <Popover.Trigger>Trigger</Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner>
              <Popover.Popup>{node()}</Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      ));
    },
  }));


  viewportConformanceTests({
    render,
    openOn: 'click',
    createComponent: (props) => (
      <Popover.Root {...props.root}>
        {(state: { payload: unknown }) => (
          <>
            <For each={props.triggers}>
              {(trigger) => <Popover.Trigger {...omit(trigger, 'key')} />}
            </For>
            <Popover.Portal {...props.portal}>
              <Popover.Positioner {...props.positioner}>
                <Popover.Popup {...props.popup}>
                  <Popover.Viewport {...props.viewport}>
                    {props.renderContent(state.payload)}
                  </Popover.Viewport>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </>
        )}
      </Popover.Root>
    ),
  });
});
