// Port of packages/react/src/utils/listbox-separator/ListboxSeparator.test.tsx (rewritten for
// Solid rendering). The ref case stays alongside `describeConformance`; the wrapper rows render
// the separator from a function, as JSX elements can't be passed around before rendering.
import { expect, describe, it } from 'vitest';
import type { JSX } from '@solidjs/web';
import { render, screen } from 'test-utils';
import { Autocomplete } from '../../autocomplete';
import { Combobox } from '../../combobox';
import { Select } from '../../select';
import { ListboxSeparator } from './ListboxSeparator';
import { describeConformance } from '../../../test/describeConformance';

describe('<ListboxSeparator />', () => {
  describeConformance((props) => <ListboxSeparator {...props} />, () => ({
    render,
    refInstanceof: window.HTMLDivElement,
  }));

  it('has role="presentation" and defaults to horizontal', () => {
    render(() => <ListboxSeparator data-testid="separator" />);

    const separator = screen.getByTestId('separator');
    expect(separator).toHaveAttribute('role', 'presentation');
    expect(separator).toHaveAttribute('data-orientation', 'horizontal');
    expect(separator).not.toHaveAttribute('aria-orientation');
  });

  it('forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => <ListboxSeparator data-testid="separator" ref={(el: HTMLDivElement) => (element = el)} />);
    expect(element).toBe(screen.getByTestId('separator'));
  });

  describe('prop: orientation', () => {
    it.each([{ orientation: 'horizontal' as const }, { orientation: 'vertical' as const }])(
      'sets data-orientation to $orientation',
      ({ orientation }) => {
        render(() => <ListboxSeparator orientation={orientation} data-testid="separator" />);

        const separator = screen.getByTestId('separator');
        expect(separator).toHaveAttribute('data-orientation', orientation);
        expect(separator).not.toHaveAttribute('aria-orientation');
      },
    );
  });

  describe.each<[string, () => JSX.Element]>([
    ['Autocomplete.Separator', () => <Autocomplete.Separator data-testid="separator" />],
    ['Combobox.Separator', () => <Combobox.Separator data-testid="separator" />],
    ['Select.Separator', () => <Select.Separator data-testid="separator" />],
  ])('%s', (_, separator) => {
    it('exposes the listbox separator behavior', () => {
      render(separator);

      const element = screen.getByTestId('separator');
      expect(element).toHaveAttribute('role', 'presentation');
      expect(element).toHaveAttribute('data-orientation', 'horizontal');
      expect(element).not.toHaveAttribute('aria-orientation');
    });
  });
});
