// Port of packages/react/src/select/filter-root/SelectFilterParts.test.tsx
//
// Solid: rewritten against `test-utils`; the rejected async `render` becomes a synchronous throw,
// or, inside the popup, an `<Errored>` boundary around the throwing part (see PORTING.md).
// `describeConformance` takes each minimal element as a component that forwards its props to the
// part (children included, for the Popup case), and `render` receives it as an accessor.
import { describe, expect, it, vi } from 'vitest';
import { Errored } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { render, screen } from 'test-utils';
import { describeConformance } from '../../../test/describeConformance';
import { Select } from '..';

describe('Select filter parts conformance', () => {
  function renderInPopup(
    node: () => JSX.Element,
    filterProps?: Partial<Select.FilterProvider.Props>,
    withInput = true,
  ) {
    return render(() => (
      <Select.FilterProvider {...filterProps}>
        <Select.Root open>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                {withInput && <Select.Input aria-label="Filter" />}
                {node()}
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </Select.FilterProvider>
    ));
  }

  function renderInList(node: () => JSX.Element) {
    return renderInPopup(() => <Select.List>{node()}</Select.List>);
  }

  describeConformance((props) => <Select.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    button: true,
    render: (node) =>
      render(() => (
        <Select.FilterProvider>
          <Select.Root>{node()}</Select.Root>
        </Select.FilterProvider>
      )),
  }));

  describeConformance((props) => <Select.Input {...props} />, () => ({
    refInstanceof: window.HTMLInputElement,
    render: (node) => renderInPopup(node, undefined, false),
  }));

  describeConformance((props) => <Select.Clear {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    button: true,
    render: (node) => renderInPopup(node, { defaultValue: 'query' }),
  }));

  describeConformance((props) => <Select.Empty {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) => renderInPopup(node),
  }));

  describeConformance(
    (props) => (
      <Select.Popup {...props}>
        <Select.Input aria-label="Filter" />
      </Select.Popup>
    ),
    () => ({
      refInstanceof: window.HTMLDivElement,
      render: (node) =>
        render(() => (
          <Select.FilterProvider>
            <Select.Root open>
              <Select.Portal>
                <Select.Positioner>{node()}</Select.Positioner>
              </Select.Portal>
            </Select.Root>
          </Select.FilterProvider>
        )),
    }),
  );

  describeConformance((props) => <Select.List {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) => renderInPopup(node),
  }));

  describeConformance((props) => <Select.Group {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render: (node) => renderInList(node),
  }));

  describeConformance((props) => <Select.Item value="a" {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    button: true,
    render: (node) => renderInList(node),
  }));

  it.each([
    { part: 'Input', element: () => <Select.Input /> },
    { part: 'Clear', element: () => <Select.Clear /> },
    { part: 'Empty', element: () => <Select.Empty /> },
  ])('throws when <Select.$part> is rendered without a filter provider', ({ part, element }) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(element)).toThrow(
        `<Select.${part}> must be placed in a select wrapped in <Select.FilterProvider>.`,
      );
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('throws when a filter part renders in a plain select', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      render(() => (
        <Select.Root open>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Errored
                  fallback={(error) => (
                    <span data-testid="error">
                      {String(typeof error === 'function' ? error() : error)}
                    </span>
                  )}
                >
                  <Select.Input aria-label="Filter" />
                </Errored>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      ));
      expect(screen.getByTestId('error')).toHaveTextContent(
        '<Select.Input> must be placed in a select wrapped in <Select.FilterProvider>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
