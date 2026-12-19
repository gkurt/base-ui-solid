// Port of packages/react/src/toast/close/ToastClose.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function, button) stays alongside `describeConformance`.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { JSX } from '@solidjs/web';
import { flush, render, screen } from 'test-utils';
import { Toast } from '..';
import { List, Button } from '../utils/test-utils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Toast.Close />', () => {
  describeConformance((props) => <Toast.Close {...props} />, () => ({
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

  function renderInRoot(node: () => JSX.Element) {
    return render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <Toast.Root toast={toast}>{node()}</Toast.Root>
        </Toast.Viewport>
      </Toast.Provider>
    ));
  }

  describe('conformance', () => {
    it('renders a button and forwards the ref', () => {
      const ref = vi.fn();
      renderInRoot(() => <Toast.Close data-testid="close" ref={ref} />);
      const close = screen.getByTestId('close');
      expect(close).toBeInstanceOf(window.HTMLButtonElement);
      expect(close).toHaveAttribute('type', 'button');
      expect(ref).toHaveBeenCalledWith(close);
    });

    it('applies `class` and `style`', () => {
      renderInRoot(() => (
        <Toast.Close data-testid="close" class={() => 'from-state'} style={{ color: 'red' }} />
      ));
      const close = screen.getByTestId('close');
      expect(close).toHaveClass('from-state');
      expect(close.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderInRoot(() => (
        <Toast.Close data-testid="close" render={(props) => <button {...props} data-rendered="" />} />
      ));
      expect(screen.getByTestId('close')).toHaveAttribute('data-rendered');
    });

    it('renders a non-native button with `nativeButton={false}`', () => {
      renderInRoot(() => (
        <Toast.Close data-testid="close" nativeButton={false} render={(props) => <span {...props} />} />
      ));
      const close = screen.getByTestId('close');
      expect(close.tagName).toBe('SPAN');
      expect(close).toHaveAttribute('role', 'button');
    });
  });

  it('closes the toast when clicked', async () => {
    const user = userEvent.setup();
    render(() => (
      <Toast.Provider>
        <Toast.Viewport data-testid="viewport">
          <List />
        </Toast.Viewport>
        <Button />
      </Toast.Provider>
    ));

    const button = screen.getByRole('button', { name: 'add' });
    const viewport = screen.getByTestId('viewport');

    await user.click(button);

    expect(screen.getByTestId('title')).not.toBe(null);

    viewport.focus();
    flush();

    const closeButton = screen.getByRole('button', { name: 'close-press' });

    await user.click(closeButton);

    expect(screen.queryByTestId('title')).toBe(null);
  });
});
