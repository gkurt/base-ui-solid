// Port of packages/react/src/select/value/SelectValue.test.tsx
// `React.useState` apps become `signal`s read through prop
// getters; "ReactNode" labels and placeholders are JSX elements.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { For } from 'solid-js';
import { fireEvent, render, screen } from 'test-utils';
import { signal } from '../../base-utils/signal';
import { Select } from '..';
import { flushMicrotasks, setupUser } from '../testUtils';
import { describeConformance } from '../../../test/describeConformance';

describe('<Select.Value />', () => {
  describeConformance((props) => <Select.Value {...props} />, () => ({
    refInstanceof: window.HTMLSpanElement,
    render(node) {
      return render(() => <Select.Root open>{node()}</Select.Root>);
    },
  }));

  beforeEach(() => {
    globalThis.BASE_UI_ANIMATIONS_DISABLED = true;
  });

  describe('prop: children', () => {
    it('accepts a function with a value parameter', async () => {
      const children = vi.fn();
      render(() => (
        <Select.Root value="1">
          <Select.Trigger>
            <Select.Value>
              {(value) => {
                children(value);
                return value;
              }}
            </Select.Value>
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="1">one</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      fireEvent.click(screen.getByText('1'));
      await flushMicrotasks();

      expect(children.mock.calls[0]?.[0]).toBe('1');
      expect(children.mock.calls[0]?.at(-1)).toBe('1');
    });

    it('overrides the text when children is a string', () => {
      render(() => (
        <Select.Root value="1">
          <Select.Value>one</Select.Value>
        </Select.Root>
      ));

      expect(screen.getByText('one')).not.toBe(null);
    });
  });

  // Solid-only: upstream renders the same React label element in the value and in the item. A
  // Solid label is a DOM node, so the value renders a copy (see `cloneRenderedNodes`).
  it('shows a rich item label in the value while the matching item renders it too', () => {
    const items = [
      { value: 'sans', label: <strong>Sans-serif</strong> },
      { value: 'serif', label: <strong>Serif</strong> },
    ];

    render(() => (
      <Select.Root value="sans" items={items} open>
        <Select.Trigger>
          <Select.Value data-testid="value" />
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner>
            <Select.Popup>
              <For each={items}>
                {(item) => (
                  <Select.Item value={item.value}>
                    <Select.ItemText>{item.label}</Select.ItemText>
                  </Select.Item>
                )}
              </For>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    ));

    expect(screen.getByTestId('value')).toHaveTextContent('Sans-serif');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Sans-serif',
      'Serif',
    ]);
  });

  describe('prop: items (object format)', () => {
    it('displays the label from items object when no children are provided', () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
        mono: 'Monospace',
      };

      render(() => (
        <Select.Root value="sans" items={items}>
          <Select.Trigger>
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="sans">Sans-serif</Select.Item>
                <Select.Item value="serif">Serif</Select.Item>
                <Select.Item value="mono">Monospace</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Sans-serif');
    });

    it('updates the label when value changes with items object', async () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
        mono: 'Monospace',
      };

      function App() {
        const [value, setValue] = signal<string | null>('sans');
        return (
          <div>
            <button onClick={() => setValue('serif')}>serif</button>
            <button onClick={() => setValue('mono')}>mono</button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)} items={items}>
              <Select.Trigger>
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="sans">Sans-serif</Select.Item>
                    <Select.Item value="serif">Serif</Select.Item>
                    <Select.Item value="mono">Monospace</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      render(() => <App />);
      const user = setupUser();

      expect(screen.getByTestId('value')).toHaveTextContent('Sans-serif');

      await user.click(screen.getByRole('button', { name: 'serif' }));
      expect(screen.getByTestId('value')).toHaveTextContent('Serif');

      await user.click(screen.getByRole('button', { name: 'mono' }));
      expect(screen.getByTestId('value')).toHaveTextContent('Monospace');
    });

    it('falls back to raw value when value is not in items object', () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
      };

      render(() => (
        <Select.Root value="unknown" items={items}>
          <Select.Value data-testid="value" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('unknown');
    });

    it('supports ReactNode labels in items object', () => {
      render(() => {
        const items = {
          sans: <span>Sans-serif</span>,
          serif: <span>Serif</span>,
        };
        return (
          <Select.Root value="sans" items={items}>
            <Select.Value data-testid="value" />
          </Select.Root>
        );
      });

      expect(screen.getByTestId('value').querySelector('span')).toHaveTextContent('Sans-serif');
    });

    it('can lookup null value', () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
        null: 'Null',
      };

      render(() => (
        <Select.Root value={null} items={items}>
          <Select.Value data-testid="value" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Null');
    });
  });

  describe('prop: items (array format)', () => {
    it('displays the label from items array when no children are provided', () => {
      const items = [
        { value: 'sans', label: 'Sans-serif' },
        { value: 'serif', label: 'Serif' },
        { value: 'mono', label: 'Monospace' },
      ];

      render(() => (
        <Select.Root value="serif" items={items}>
          <Select.Trigger>
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="sans">Sans-serif</Select.Item>
                <Select.Item value="serif">Serif</Select.Item>
                <Select.Item value="mono">Monospace</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Serif');
    });

    it('updates the label when value changes with items array', async () => {
      const items = [
        { value: 'sans', label: 'Sans-serif' },
        { value: 'serif', label: 'Serif' },
        { value: 'mono', label: 'Monospace' },
      ];

      function App() {
        const [value, setValue] = signal<string | null>('sans');
        return (
          <div>
            <button onClick={() => setValue('serif')}>serif</button>
            <button onClick={() => setValue('mono')}>mono</button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)} items={items}>
              <Select.Trigger>
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <Select.Item value="sans">Sans-serif</Select.Item>
                    <Select.Item value="serif">Serif</Select.Item>
                    <Select.Item value="mono">Monospace</Select.Item>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      render(() => <App />);
      const user = setupUser();

      expect(screen.getByTestId('value')).toHaveTextContent('Sans-serif');

      await user.click(screen.getByRole('button', { name: 'serif' }));
      expect(screen.getByTestId('value')).toHaveTextContent('Serif');

      await user.click(screen.getByRole('button', { name: 'mono' }));
      expect(screen.getByTestId('value')).toHaveTextContent('Monospace');
    });

    it('falls back to raw value when value is not in items array', () => {
      const items = [
        { value: 'sans', label: 'Sans-serif' },
        { value: 'serif', label: 'Serif' },
      ];

      render(() => (
        <Select.Root value="unknown" items={items}>
          <Select.Value data-testid="value" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('unknown');
    });

    it('supports ReactNode labels in items array', () => {
      render(() => {
        const items = [
          { value: 'bold', label: <strong>Bold Text</strong> },
          { value: 'italic', label: <em>Italic Text</em> },
        ];
        return (
          <Select.Root value="bold" items={items}>
            <Select.Value data-testid="value" />
          </Select.Root>
        );
      });

      expect(screen.getByTestId('value').querySelector('strong')).toHaveTextContent('Bold Text');
    });

    it('is not stale after being updated', async () => {
      function App() {
        const [value, setValue] = signal<string | null>('a');
        const [items, setItems] = signal([
          { value: 'a', label: 'a' },
          { value: 'b', label: 'b' },
        ]);

        function updateItems() {
          setItems([
            { value: 'a', label: 'a new' },
            { value: 'b', label: 'b new' },
            { value: 'c', label: 'c' },
          ]);
        }

        return (
          <div>
            <button onClick={updateItems}>update</button>
            <button onClick={() => setValue('c')}>select c</button>
            <Select.Root value={value()} onValueChange={(v) => setValue(v)} items={items()}>
              <Select.Trigger>
                <Select.Value data-testid="value" />
              </Select.Trigger>
              <Select.Portal>
                <Select.Positioner>
                  <Select.Popup>
                    <For each={items()} keyed={(item) => item.value}>
                      {(item) => <Select.Item value={item().value}>{item().label}</Select.Item>}
                    </For>
                  </Select.Popup>
                </Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </div>
        );
      }

      render(() => <App />);
      const user = setupUser();

      expect(screen.getByTestId('value')).toHaveTextContent('a');

      await user.click(screen.getByRole('button', { name: 'update' }));

      expect(screen.getByTestId('value')).toHaveTextContent('a new');

      await user.click(screen.getByRole('button', { name: 'select c' }));

      expect(screen.getByTestId('value')).toHaveTextContent('c');
    });
  });

  describe('prop: itemToStringLabel', () => {
    it('uses custom itemToStringLabel function', () => {
      const items = [
        { country: 'United States', code: 'US' },
        { country: 'Canada', code: 'CA' },
      ];

      render(() => (
        <Select.Root
          value={items[1]}
          itemToStringLabel={(i: any) => i.country}
          itemToStringValue={(i: any) => i.code}
        >
          <Select.Trigger>
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                {items.map((it) => (
                  <Select.Item value={it}>{it.country}</Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Canada');
    });

    it('falls back to label/value properties when functions are not provided', () => {
      const items = [
        { label: 'United States', value: 'US' },
        { label: 'Canada', value: 'CA' },
      ];

      render(() => (
        <Select.Root name="country" value={items[1]}>
          <Select.Trigger>
            <Select.Value data-testid="value" />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                {items.map((it) => (
                  <Select.Item value={it}>{it.label}</Select.Item>
                ))}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Canada');

      const hiddenInput = screen.getByRole('textbox', {
        hidden: true,
      });
      expect(hiddenInput).toHaveValue('CA');
    });
  });

  describe('prop: children (takes precedence over items)', () => {
    it('uses children string over items object', () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
      };

      render(() => (
        <Select.Root value="sans" items={items}>
          <Select.Value data-testid="value">Custom Text</Select.Value>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Custom Text');
    });

    it('uses children function over items array', () => {
      const items = [
        { value: 'sans', label: 'Sans-serif' },
        { value: 'serif', label: 'Serif' },
      ];

      render(() => (
        <Select.Root value="sans" items={items}>
          <Select.Value data-testid="value">{(value) => `Custom: ${value}`}</Select.Value>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Custom: sans');
    });
  });

  it('changes text when the value changes', async () => {
    function App() {
      const [value, setValue] = signal<string | null>(null);
      return (
        <div>
          <button onClick={() => setValue('1')}>1</button>
          <button onClick={() => setValue('2')}>2</button>
          <button onClick={() => setValue(null)}>null</button>
          <Select.Root value={value()} onValueChange={(v) => setValue(v)}>
            <Select.Trigger>
              <Select.Value data-testid="value">{(val) => val ?? 'initial'}</Select.Value>
            </Select.Trigger>
            <Select.Portal>
              <Select.Positioner>
                <Select.Popup>
                  <Select.Item value="1">1</Select.Item>
                  <Select.Item value="2">2</Select.Item>
                </Select.Popup>
              </Select.Positioner>
            </Select.Portal>
          </Select.Root>
        </div>
      );
    }

    render(() => <App />);
    const user = setupUser();

    await user.click(screen.getByText('initial'));
    await flushMicrotasks();

    await user.click(screen.getByRole('button', { name: '1' }));
    expect(screen.getByTestId('value')).toHaveTextContent('1');

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByTestId('value')).toHaveTextContent('2');

    await user.click(screen.getByRole('button', { name: 'null' }));
    expect(screen.getByTestId('value')).toHaveTextContent('initial');
  });

  describe('prop: multiple', () => {
    it('displays comma-separated labels for multiple values with items object', () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
        mono: 'Monospace',
      };

      render(() => (
        <Select.Root value={['sans', 'serif']} items={items} multiple>
          <Select.Trigger>
            <span data-testid="value">
              <Select.Value />
            </span>
          </Select.Trigger>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Sans-serif, Serif');
    });

    it('displays comma-separated labels for multiple values with items array', () => {
      const items = [
        { value: 'serif', label: 'Serif' },
        { value: 'mono', label: 'Monospace' },
      ];

      render(() => (
        <Select.Root value={['serif', 'mono']} items={items} multiple>
          <Select.Trigger>
            <span data-testid="value">
              <Select.Value />
            </span>
          </Select.Trigger>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Serif, Monospace');
    });

    it('supports ReactNode labels for multiple selections', () => {
      render(() => {
        const items = [
          { value: 'bold', label: <strong>Bold Text</strong> },
          { value: 'italic', label: <em>Italic Text</em> },
        ];
        return (
          <Select.Root value={['bold', 'italic']} items={items} multiple>
            <Select.Trigger>
              <span data-testid="value">
                <Select.Value />
              </span>
            </Select.Trigger>
          </Select.Root>
        );
      });

      const value = screen.getByTestId('value');
      expect(value.querySelector('strong')).toHaveTextContent('Bold Text');
      expect(value.querySelector('em')).toHaveTextContent('Italic Text');
      expect(value).toHaveTextContent('Bold Text, Italic Text');
    });

    it('falls back to raw values when no items are provided', () => {
      render(() => (
        <Select.Root value={['serif', 'mono']} multiple>
          <Select.Trigger>
            <span data-testid="value">
              <Select.Value />
            </span>
          </Select.Trigger>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('serif, mono');
    });

    it('displays single value when only one value is selected in multiple mode', () => {
      render(() => (
        <Select.Root value={['sans']} multiple>
          <Select.Value data-testid="value" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('sans');
    });

    it('displays empty when no values are selected in multiple mode', () => {
      render(() => (
        <Select.Root value={[]} multiple>
          <Select.Value data-testid="value" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('');
    });

    it('children function receives array of values in multiple mode', () => {
      const children = vi.fn();
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
      };

      render(() => (
        <Select.Root value={['sans', 'serif']} items={items} multiple>
          <Select.Value>
            {(values) => {
              children(values);
              return `Selected: ${Array.isArray(values) ? values.join(' + ') : values}`;
            }}
          </Select.Value>
        </Select.Root>
      ));

      expect(children.mock.calls[0]?.[0]).toEqual(['sans', 'serif']);
      expect(screen.getByText('Selected: sans + serif')).not.toBe(null);
    });

    it('children prop takes precedence over items in multiple mode', () => {
      const items = {
        sans: 'Sans-serif',
        serif: 'Serif',
      };

      render(() => (
        <Select.Root value={['sans', 'serif']} items={items} multiple>
          <Select.Value data-testid="value">Custom Multiple Text</Select.Value>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Custom Multiple Text');
    });

    it('defaults to empty array when no value is provided', () => {
      const renderValue = vi.fn();

      render(() => (
        <Select.Root multiple>
          <Select.Value>{renderValue}</Select.Value>
        </Select.Root>
      ));

      expect(renderValue.mock.calls[0]?.[0]).toEqual([]);
    });
  });

  describe('prop: placeholder', () => {
    it('displays placeholder when no value is selected', () => {
      render(() => (
        <Select.Root>
          <Select.Value data-testid="value" placeholder="Select an option" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Select an option');
    });

    it('displays placeholder when value is null', () => {
      render(() => (
        <Select.Root value={null}>
          <Select.Value data-testid="value" placeholder="Select an option" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Select an option');
    });

    it('does not display placeholder when value is selected', () => {
      render(() => (
        <Select.Root value="option1">
          <Select.Value data-testid="value" placeholder="Select an option" />
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="option1">Option 1</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('option1');
    });

    it('children prop takes precedence over placeholder', () => {
      render(() => (
        <Select.Root>
          <Select.Value data-testid="value" placeholder="Select an option">
            Custom Text
          </Select.Value>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Custom Text');
    });

    it('children function takes precedence over placeholder', () => {
      render(() => (
        <Select.Root>
          <Select.Value data-testid="value" placeholder="Select an option">
            {(value) => value || 'Function fallback'}
          </Select.Value>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Function fallback');
    });

    it('null item label in items takes precedence over placeholder', () => {
      const items = [
        { value: null, label: 'None' },
        { value: 'option1', label: 'Option 1' },
      ];

      render(() => (
        <Select.Root items={items}>
          <Select.Value data-testid="value" placeholder="Select an option" />
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value={null}>None</Select.Item>
                <Select.Item value="option1">Option 1</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('None');
    });

    it('uses placeholder when items have null value without label', () => {
      const items = [
        { value: null, label: null },
        { value: 'option1', label: 'Option 1' },
      ];

      render(() => (
        <Select.Root items={items}>
          <Select.Value data-testid="value" placeholder="Select an option" />
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value={null}>None</Select.Item>
                <Select.Item value="option1">Option 1</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Select an option');
    });

    it('displays placeholder when object items do not have a null key', () => {
      const items = {
        option1: 'Option 1',
        option2: 'Option 2',
      };

      render(() => (
        <Select.Root items={items}>
          <Select.Value data-testid="value" placeholder="Select an option" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('Select an option');
    });

    it('null key label in object items takes precedence over placeholder', () => {
      const items = {
        null: 'None',
        option1: 'Option 1',
      };

      render(() => (
        <Select.Root items={items}>
          <Select.Value data-testid="value" placeholder="Select an option" />
        </Select.Root>
      ));

      expect(screen.getByTestId('value')).toHaveTextContent('None');
    });

    it('supports ReactNode as placeholder', () => {
      render(() => (
        <Select.Root>
          <Select.Value
            data-testid="value"
            placeholder={<span data-testid="placeholder">Select an option</span>}
          />
        </Select.Root>
      ));

      expect(screen.getByTestId('placeholder')).toHaveTextContent('Select an option');
    });
  });
});
