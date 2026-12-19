// Port of packages/react/src/menu/backdrop/MenuBackdrop.test.tsx
// The direct ref check stays alongside `describeConformance`.
import { describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createEffect } from 'solid-js';
import { render, screen, waitFor } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.Backdrop />', () => {
  describeConformance((props) => <Menu.Backdrop {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <Menu.Root open>{node()}</Menu.Root>);
    },
  }));

  it('renders a div and forwards its ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Menu.Root open>
        <Menu.Backdrop data-testid="backdrop" ref={(node: HTMLDivElement) => (element = node)} />
      </Menu.Root>
    ));

    expect(element).toBe(screen.getByTestId('backdrop'));
    expect(element).toHaveAttribute('role', 'presentation');
  });

  it.each([false, true])(
    'does not start an entry phase when initially open (controlled=%s)',
    (controlled) => {
      const statuses = new Set<Menu.Backdrop.State['transitionStatus']>();

      function RecordState(props: { state: Menu.Backdrop.State }) {
        createEffect(
          () => props.state.transitionStatus,
          (status) => {
            statuses.add(status);
          },
        );
        return null;
      }

      render(() => (
        <Menu.Root
          {...(controlled ? { open: true } : { defaultOpen: true })}
        >
          <Menu.Backdrop
            render={(props, state) => (
              <div {...props}>
                <RecordState state={state} />
              </div>
            )}
          />
        </Menu.Root>
      ));

      expect(statuses).toEqual(new Set([undefined]));
    },
  );

  it('sets `pointer-events: none` style on backdrop if opened by hover', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger delay={0} openOnHover>
          Open
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Backdrop data-testid="backdrop" />
          <Menu.Positioner>
            <Menu.Popup />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    await user.hover(screen.getByText('Open'));

    await waitFor(() => {
      expect(screen.getByTestId('backdrop').style.pointerEvents).toBe('none');
    });
  });

  it('does not set `pointer-events: none` style on backdrop if opened by click', async () => {
    const user = userEvent.setup();
    render(() => (
      <Menu.Root>
        <Menu.Trigger delay={0}>Open</Menu.Trigger>
        <Menu.Portal>
          <Menu.Backdrop data-testid="backdrop" />
          <Menu.Positioner>
            <Menu.Popup />
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    await user.click(screen.getByText('Open'));

    await waitFor(() => {
      expect(screen.getByTestId('backdrop').style.pointerEvents).not.toBe('none');
    });
  });
});
