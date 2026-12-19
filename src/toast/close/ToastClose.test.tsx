// Port of packages/react/src/toast/close/ToastClose.test.tsx
//
// Solid: rewritten against `test-utils`.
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
