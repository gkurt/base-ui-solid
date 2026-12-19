// Port of packages/react/src/toast/content/ToastContent.test.tsx
//
// Solid: rewritten against `test-utils`. The 'conformance' block (element, ref, class, style,
// render function) stays alongside `describeConformance`. The toast list is a keyed `<For>`.
import { describe, expect, it, vi } from 'vitest';
import { createSignal, For } from 'solid-js';
import { fireEvent, render, screen } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

const toast = {
  id: 'test',
  title: 'Toast title',
};

describe('<Toast.Content />', () => {
  describeConformance((props) => <Toast.Content {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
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

  function renderContent(props: Toast.Content.Props) {
    return render(() => (
      <Toast.Provider>
        <Toast.Viewport>
          <Toast.Root toast={toast}>
            <Toast.Content data-testid="content" {...props} />
          </Toast.Root>
        </Toast.Viewport>
      </Toast.Provider>
    ));
  }

  describe('conformance', () => {
    it('renders a div and forwards the ref', () => {
      const ref = vi.fn();
      renderContent({ ref });
      const content = screen.getByTestId('content');
      expect(content).toBeInstanceOf(window.HTMLDivElement);
      expect(ref).toHaveBeenCalledWith(content);
    });

    it('applies `class` and `style`', () => {
      renderContent({ class: () => 'from-state', style: { color: 'red' } });
      const content = screen.getByTestId('content');
      expect(content).toHaveClass('from-state');
      expect(content.style.color).toBe('red');
    });

    it('renders the `render` function with its props', () => {
      renderContent({ render: (props) => <section {...props} /> });
      expect(screen.getByTestId('content').tagName).toBe('SECTION');
    });
  });

  function App() {
    const { toasts, add } = Toast.useToastManager();
    const [count, setCount] = createSignal(0);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            const next = count() + 1;
            setCount(next);
            add({ title: `toast-${next}` });
          }}
        >
          add
        </button>
        <Toast.Viewport data-testid="viewport">
          <For each={toasts()} keyed={(toastItem) => toastItem.id}>
            {(toastItem) => (
              <Toast.Root toast={toastItem()}>
                <Toast.Content data-testid={`content-${toastItem().title}`}>
                  <Toast.Title />
                </Toast.Content>
              </Toast.Root>
            )}
          </For>
        </Toast.Viewport>
      </>
    );
  }

  it('marks content behind the frontmost toast with data-behind', () => {
    render(() => (
      <Toast.Provider>
        <App />
      </Toast.Provider>
    ));

    const addButton = screen.getByRole('button', { name: 'add' });
    fireEvent.click(addButton);
    fireEvent.click(addButton);

    // The newest toast is at the front; the older one sits behind it.
    expect(screen.getByTestId('content-toast-2')).not.toHaveAttribute('data-behind');
    expect(screen.getByTestId('content-toast-1')).toHaveAttribute('data-behind');
  });

  it('reflects the expanded state when the viewport is hovered', () => {
    render(() => (
      <Toast.Provider>
        <App />
      </Toast.Provider>
    ));

    fireEvent.click(screen.getByRole('button', { name: 'add' }));

    const content = screen.getByTestId('content-toast-1');
    expect(content).not.toHaveAttribute('data-expanded');

    fireEvent.mouseEnter(screen.getByTestId('viewport'));
    expect(content).toHaveAttribute('data-expanded');
  });
});
