// Port of packages/react/src/toast/action/ToastAction.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function, button) stays alongside `describeConformance`.
// Changed: the React-element `render` cases become render functions. A render function is opaque
// here, so 'does not render a childless render prop when there is no action content' uses a tag
// name `render` (see `shouldRenderPart`).
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { JSX } from '@solidjs/web';
import { render, screen } from 'test-utils';
import { Toast } from '..';
import { List, Button } from '../utils/test-utils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Toast.Action />', () => {
  describeConformance((props) => <Toast.Action {...props}>action</Toast.Action>, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render(node) {
      return render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <Toast.Root toast={toast}>{node()}</Toast.Root>
          </Toast.Viewport>
        </Toast.Provider>
      ));
    },
  }));

  const toast: Toast.Root.ToastObject = {
    id: 'test',
    title: 'title',
  };

  function renderInRoot(node: () => JSX.Element, rootToast: Toast.Root.ToastObject = toast) {
    return render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <Toast.Root toast={rootToast}>{node()}</Toast.Root>
        </Toast.Viewport>
      </Toast.Provider>
    ));
  }

  describe('conformance', () => {
    it('renders a button and forwards the ref', () => {
      const ref = vi.fn();
      renderInRoot(() => (
        <Toast.Action data-testid="action" ref={ref}>
          action
        </Toast.Action>
      ));
      const action = screen.getByTestId('action');
      expect(action).toBeInstanceOf(window.HTMLButtonElement);
      expect(action).toHaveAttribute('type', 'button');
      expect(ref).toHaveBeenCalledWith(action);
    });

    it('applies `class` and `style`', () => {
      renderInRoot(() => (
        <Toast.Action data-testid="action" class={() => 'from-state'} style={{ color: 'red' }}>
          action
        </Toast.Action>
      ));
      const action = screen.getByTestId('action');
      expect(action).toHaveClass('from-state');
      expect(action.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderInRoot(() => (
        <Toast.Action data-testid="action" render={(props) => <button {...props} data-rendered="" />}>
          action
        </Toast.Action>
      ));
      expect(screen.getByTestId('action')).toHaveAttribute('data-rendered');
      expect(screen.getByTestId('action')).toHaveTextContent('action');
    });

    it('renders a non-native button with `nativeButton={false}`', () => {
      renderInRoot(() => (
        <Toast.Action data-testid="action" nativeButton={false} render={(props) => <span {...props} />}>
          action
        </Toast.Action>
      ));
      const action = screen.getByTestId('action');
      expect(action.tagName).toBe('SPAN');
      expect(action).toHaveAttribute('role', 'button');
    });
  });

  it('performs an action when clicked', async () => {
    const onClick = vi.fn();

    function AddButton() {
      const { add } = Toast.useToastManager();
      return (
        <button
          type="button"
          onClick={() =>
            add({
              title: 'title',
              actionProps: {
                children: 'action',
                onClick,
              },
            })
          }
        >
          add
        </button>
      );
    }

    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <List />
        </Toast.Viewport>
        <AddButton />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));
    expect(onClick).not.toHaveBeenCalled();

    await user.click(screen.getByTestId('action'));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('forwards actionProps to the button', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));

    expect(screen.getByTestId('action').id).toBe('action');
  });

  it('does not render if it has no children', async () => {
    function AddButton() {
      const { add } = Toast.useToastManager();
      return (
        <button
          type="button"
          onClick={() =>
            add({
              actionProps: {
                children: undefined,
              },
            })
          }
        >
          add
        </button>
      );
    }

    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <List />
        </Toast.Viewport>
        <AddButton />
      </Toast.Provider>
    ));

    await user.click(screen.getByRole('button', { name: 'add' }));

    expect(screen.queryByTestId('action')).toBe(null);
  });

  it('renders content passed through the render prop', () => {
    renderInRoot(() => (
      <Toast.Action render={(props) => <button {...props}>render prop action</button>} />
    ));

    expect(screen.getByText('render prop action')).not.toBe(null);
  });

  it('does not render a childless render prop when there is no action content', () => {
    renderInRoot(() => <Toast.Action render="button" data-testid="action-render" />);

    expect(screen.queryByTestId('action-render')).toBe(null);
  });

  it('renders the toast action content through a childless render prop', () => {
    renderInRoot(
      () => <Toast.Action render={(props) => <button {...props} />} />,
      { id: 'test', actionProps: { children: 'Undo' } },
    );

    expect(screen.getByText('Undo')).not.toBe(null);
  });
});
