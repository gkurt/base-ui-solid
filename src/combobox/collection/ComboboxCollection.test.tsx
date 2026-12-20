// Port of packages/react/src/combobox/collection/ComboboxCollection.test.tsx
import { expect, describe, it } from 'vitest';
import { createSignal } from 'solid-js';
import { flush, render, screen } from '../../../test/utils';
import { Combobox } from '..';

describe('<Combobox.Collection />', () => {
  it('renders filtered items', () => {
    render(() => (
      <Combobox.Root items={['alpha', 'beta', 'alpine']} defaultOpen>
        <Combobox.Input />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Collection>
                  {(item) => (
                    <Combobox.Item value={item} data-testid={`item-${item}`}>
                      {item}
                    </Combobox.Item>
                  )}
                </Combobox.Collection>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    expect(screen.getByTestId('item-alpha')).not.toBe(null);
    expect(screen.getByTestId('item-beta')).not.toBe(null);
    expect(screen.getByTestId('item-alpine')).not.toBe(null);
  });

  it('renders nothing when a nested group does not provide items', () => {
    render(() => (
      <Combobox.Root defaultOpen>
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Group data-testid="group">
                  <Combobox.Collection>{(item) => <span>{item}</span>}</Combobox.Collection>
                </Combobox.Group>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));

    expect(screen.getByTestId('group')).toBeEmptyDOMElement();
  });

  // Solid-only: the port read `children` once (upstream maps with the current function).
  it('renders rows with a `children` function that changes after mount', () => {
    const [prefix, setPrefix] = createSignal<'a' | 'b'>('a');
    const rowA = (item: string) => (
      <Combobox.Item value={item} data-testid={`a-${item}`}>
        {item}
      </Combobox.Item>
    );
    const rowB = (item: string) => (
      <Combobox.Item value={item} data-testid={`b-${item}`}>
        {item}
      </Combobox.Item>
    );
    render(() => (
      <Combobox.Root items={['alpha', 'beta']} defaultOpen>
        <Combobox.Input />
        <Combobox.Portal>
          <Combobox.Positioner>
            <Combobox.Popup>
              <Combobox.List>
                <Combobox.Collection>{prefix() === 'a' ? rowA : rowB}</Combobox.Collection>
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    ));
    expect(screen.getByTestId('a-alpha')).not.toBe(null);

    setPrefix('b');
    flush();
    expect(screen.queryByTestId('a-alpha')).toBe(null);
    expect(screen.getByTestId('b-alpha')).not.toBe(null);
    expect(screen.getByTestId('b-beta')).not.toBe(null);
  });
});
