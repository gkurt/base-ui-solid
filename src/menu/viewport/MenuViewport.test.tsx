// Port of packages/react/src/menu/viewport/MenuViewport.test.tsx
// `viewportConformanceTests` (`openOn: 'click'`) runs from `test/viewportConformanceTests.tsx` (see
// its header for the simulated morph transitions and the dropped StrictMode / fixed-positioner
// layout cases).
import { describe } from 'vitest';
import { For, omit } from 'solid-js';
import { render } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { viewportConformanceTests } from '../../../test/viewportConformanceTests';

describe('<Menu.Viewport />', () => {
  describeConformance((props) => <Menu.Viewport {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Trigger>Trigger</Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>{node()}</Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
  }));

  viewportConformanceTests({
    render,
    openOn: 'click',
    createComponent: (props) => (
      <Menu.Root {...props.root}>
        {(state: { payload: unknown }) => (
          <>
            <For each={props.triggers}>
              {(trigger) => <Menu.Trigger {...omit(trigger, 'key')} />}
            </For>
            <Menu.Portal {...props.portal}>
              <Menu.Positioner {...props.positioner}>
                <Menu.Popup {...props.popup}>
                  <Menu.Viewport {...props.viewport}>
                    {props.renderContent(state.payload)}
                  </Menu.Viewport>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </>
        )}
      </Menu.Root>
    ),
  });
});
