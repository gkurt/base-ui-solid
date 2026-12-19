// Port of packages/react/src/filter-dropdown/clear/FilterDropdownClear.test.tsx
//
// Solid: rewritten against `test-utils`. `render={<div />}` becomes `render="div"`.
// `describeConformance` takes the minimal element as a component and `render` an accessor.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { render, screen } from 'test-utils';
import * as FilterDropdown from '../../../test/filterDropdown';
import { describeConformance } from '../../../test/describeConformance';
import type { FilterDropdownRoot } from '../root/FilterDropdownRoot';
import { resetBrowserPointer } from '../../../test/resetBrowserPointer';

describe('<FilterDropdown.Clear />', () => {
  beforeEach(resetBrowserPointer);

  describeConformance((props) => <FilterDropdown.Clear {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    button: true,
    render(node) {
      return render(() => (
        <ControlledFilterDropdownRoot initialValue="can">
          <FilterDropdown.Popup id={undefined}>
            <FilterDropdown.Input aria-label="Filter" />
            {node()}
          </FilterDropdown.Popup>
        </ControlledFilterDropdownRoot>
      ));
    },
  }));

  it('does not render when the filter value is empty', () => {
    render(() => (
      <ControlledFilterDropdownRoot>
        <FilterDropdown.Popup id={undefined}>
          <FilterDropdown.Input aria-label="Filter" />
          <FilterDropdown.Clear data-testid="clear" />
        </FilterDropdown.Popup>
      </ControlledFilterDropdownRoot>
    ));

    expect(screen.queryByTestId('clear')).toBe(null);
  });

  it('clears the filter value and focuses the input when clicked', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <ControlledFilterDropdownRoot initialValue="can" onValueChange={onValueChange}>
        <FilterDropdown.Popup id={undefined}>
          <FilterDropdown.Input aria-label="Filter countries" />
          <FilterDropdown.Clear aria-label="Clear filter" />
        </FilterDropdown.Popup>
      </ControlledFilterDropdownRoot>
    ));

    const input = screen.getByRole('searchbox', { name: 'Filter countries' });
    await user.click(screen.getByLabelText('Clear filter'));

    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(screen.queryByLabelText('Clear filter')).toBe(null);
    expect(onValueChange).toHaveBeenLastCalledWith(
      '',
      expect.objectContaining({ reason: 'clear-press' }),
    );
  });

  it('does nothing when disabled', async () => {
    const user = userEvent.setup();
    render(() => (
      <ControlledFilterDropdownRoot initialValue="can">
        <FilterDropdown.Popup id={undefined}>
          <FilterDropdown.Input aria-label="Filter countries" />
          <FilterDropdown.Clear aria-label="Clear filter" disabled />
        </FilterDropdown.Popup>
      </ControlledFilterDropdownRoot>
    ));

    const clear = screen.getByLabelText('Clear filter');
    expect(clear).toBeDisabled();

    await user.click(clear);

    expect(screen.getByRole('searchbox', { name: 'Filter countries' })).toHaveValue('can');
  });

  it('ignores a click on a disabled non-native button', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();

    render(() => (
      <ControlledFilterDropdownRoot initialValue="can" onValueChange={onValueChange}>
        <FilterDropdown.Popup id={undefined}>
          <FilterDropdown.Input aria-label="Filter countries" />
          <FilterDropdown.Clear
            aria-label="Clear filter"
            disabled
            nativeButton={false}
            render="div"
          />
        </FilterDropdown.Popup>
      </ControlledFilterDropdownRoot>
    ));

    await user.click(screen.getByLabelText('Clear filter'));

    expect(onValueChange).not.toHaveBeenCalled();
  });
});

interface ControlledFilterDropdownRootProps {
  children: JSX.Element;
  initialValue?: string;
  onValueChange?: FilterDropdownRoot.Props['onValueChange'];
}

function ControlledFilterDropdownRoot(props: ControlledFilterDropdownRootProps) {
  const [value, setValue] = signal(props.initialValue ?? '');
  const listRef = { current: [] as Array<HTMLElement | null> };

  return (
    <FilterDropdown.Root
      open
      value={value()}
      listRef={listRef}
      getActiveIndex={getNoActiveIndex}
      setActiveIndex={() => {}}
      onValueChange={(nextValue, eventDetails) => {
        props.onValueChange?.(nextValue, eventDetails);
        setValue(nextValue);
      }}
    >
      {props.children}
    </FilterDropdown.Root>
  );
}

function getNoActiveIndex() {
  return null;
}
