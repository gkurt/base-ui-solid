// Port of packages/react/src/utils/listbox-separator/ListboxSeparator.test.tsx (rewritten for
// Solid rendering). The Autocomplete/Combobox/Select wrapper cases wait for those components.
import { expect, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { ListboxSeparator } from './ListboxSeparator';

describe('<ListboxSeparator />', () => {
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
});
