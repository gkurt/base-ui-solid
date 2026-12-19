// Port of packages/react/src/toast/utils/useToastLabelPart.test.tsx
//
// Solid: rewritten against `test-utils`; `rerender`/`setProps` become signals and `key`ed parts
// `<Show>`s. React-element `render` props become render functions, except where the case needs a
// childless `render` that stays conditional: render functions are opaque here, so that one uses a
// tag name (see `shouldRenderPart`).
// Dropped (a React element `render` has no Solid counterpart; a render function is opaque, so its
// id can't be read; see `src/internals/resolveRenderedId.ts`):
// - 'wires the attribute to the id of the render element' and 'does not add the attribute when the
//   render element removes the id': they read the id from a React element's props.
// - 'does not let an older part without an id clear a newer part': it switches the old part to a
//   React element `render` that removes the id.
import { describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { createSignal, Errored, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { flush, render, screen } from 'test-utils';
import { Toast } from '..';
import { List, Button } from './test-utils';

interface LabelPartCase {
  name: string;
  Part: (props: Toast.Title.Props & Toast.Description.Props) => JSX.Element;
  field: 'title' | 'description';
  attribute: string;
}

const cases: LabelPartCase[] = [
  { name: 'Toast.Title', Part: Toast.Title as any, field: 'title', attribute: 'aria-labelledby' },
  {
    name: 'Toast.Description',
    Part: Toast.Description as any,
    field: 'description',
    attribute: 'aria-describedby',
  },
];

describe('useToastLabelPart', () => {
  describe.each(cases)('<$name />', ({ Part, field, attribute }) => {
    function renderInRoot(node: () => JSX.Element, toast: Toast.Root.ToastObject = { id: 'test' }) {
      return render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <Toast.Root toast={toast} data-testid="root">
              {node()}
            </Toast.Root>
          </Toast.Viewport>
        </Toast.Provider>
      ));
    }

    async function addToastFromManager() {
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
    }

    // Solid: the error is caught by an `Errored` boundary instead of rejecting the render call.
    it('throws a descriptive error when rendered outside <Toast.Root>', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      try {
        render(() => (
          <Toast.Provider>
            <Toast.Viewport>
              <Errored
                fallback={(error) => (
                  <span data-testid="error">
                    {String(typeof error === 'function' ? error() : error)}
                  </span>
                )}
              >
                <Part />
              </Errored>
            </Toast.Viewport>
          </Toast.Provider>
        ));
        expect(screen.getByTestId('error')).toHaveTextContent(
          'ToastRootContext is missing. Toast parts must be used within <Toast.Root>.',
        );
      } finally {
        errorSpy.mockRestore();
      }
    });

    it(`renders the toast ${field} by default`, async () => {
      await addToastFromManager();

      expect(screen.getByTestId(field)).toHaveTextContent(field);
    });

    it(`adds ${attribute} to the root element`, async () => {
      await addToastFromManager();

      expect(screen.getByTestId('root')).toHaveAttribute(attribute, screen.getByTestId(field).id);
    });

    it('does not render if it has no children', async () => {
      function AddButton() {
        const { add } = Toast.useToastManager();
        return (
          <button type="button" onClick={() => add({ [field]: undefined })}>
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

      expect(screen.getByTestId('root')).not.toHaveAttribute(attribute);
      expect(screen.queryByTestId(field)).toBe(null);
    });

    it('renders a numeric zero child', () => {
      renderInRoot(() => <Part>{0}</Part>);

      expect(screen.getByText('0')).toBeInTheDocument();
    });

    describe('prop: render', () => {
      it('renders content passed through the render prop', () => {
        renderInRoot(() => <Part render={(props) => <div {...props}>render prop content</div>} />);

        expect(screen.getByText('render prop content')).toBeInTheDocument();
      });

      it('renders content passed through a render function', () => {
        renderInRoot(() => <Part render={(props) => <div {...props}>render fn</div>} />);

        expect(screen.getByText('render fn')).toBeInTheDocument();
      });

      it(`wires ${attribute} to a part rendered through the render prop`, () => {
        renderInRoot(() => <Part render={(props) => <div {...props}>render prop content</div>} />);

        expect(screen.getByTestId('root')).toHaveAttribute(
          attribute,
          screen.getByText('render prop content').id,
        );
      });

      it(`renders the toast ${field} through a childless render prop`, () => {
        renderInRoot(() => <Part render={(props) => <div {...props} />} />, {
          id: 'test',
          [field]: 'Toast content',
        });

        expect(screen.getByText('Toast content')).toBeInTheDocument();
      });

      it('does not render a childless render prop when there is no content', () => {
        renderInRoot(() => <Part render="div" data-testid="part-render" />);

        expect(screen.queryByTestId('part-render')).toBe(null);
        expect(screen.getByTestId('root')).not.toHaveAttribute(attribute);
      });

      it('does not render when a render function returns no element', () => {
        renderInRoot(() => <Part data-testid="part-render" render={() => null} />);

        expect(screen.getByTestId('root')).toBeInTheDocument();
        expect(screen.queryByTestId('part-render')).toBe(null);
      });
    });

    it(`clears ${attribute} from the root when the content is removed`, async () => {
      const [content, setContent] = createSignal<string | null>('Toast content');

      const user = userEvent.setup();
      render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <Toast.Root toast={{ id: 'test' }} data-testid="root">
              <Part id="part">{content()}</Part>
            </Toast.Root>
          </Toast.Viewport>
          <button type="button" onClick={() => setContent(null)}>
            clear
          </button>
        </Toast.Provider>
      ));

      const rootElement = screen.getByTestId('root');
      expect(rootElement).toHaveAttribute(attribute, 'part');

      await user.click(screen.getByRole('button', { name: 'clear' }));

      expect(screen.queryByText('Toast content')).toBe(null);
      expect(rootElement).not.toHaveAttribute(attribute);
    });

    it('does not let an older part cleanup clear a newer part', () => {
      const [parts, setParts] = createSignal<'old' | 'both' | 'new'>('old');

      render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <Toast.Root toast={{ id: 'test' }} data-testid="root">
              <Show when={parts() !== 'new'}>
                <Part id="old-part">Old</Part>
              </Show>
              <Show when={parts() !== 'old'}>
                <Part id="new-part">New</Part>
              </Show>
            </Toast.Root>
          </Toast.Viewport>
        </Toast.Provider>
      ));

      const root = screen.getByTestId('root');
      expect(root).toHaveAttribute(attribute, 'old-part');

      setParts('both');
      flush();
      expect(root).toHaveAttribute(attribute, 'new-part');

      setParts('new');
      flush();
      expect(root).toHaveAttribute(attribute, 'new-part');
    });
  });
});
