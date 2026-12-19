// Port of packages/react/src/toolbar/separator/ToolbarSeparator.test.tsx
// Dropped: describeConformance (no shared harness yet).
import { expect, vi, describe, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Toolbar } from '..';

describe('<Toolbar.Separator />', () => {
  it.each([
    ['horizontal', 'vertical'],
    ['vertical', 'horizontal'],
  ] as const)('uses a %s separator in a %s toolbar', (separatorOrientation, toolbarOrientation) => {
    render(() => (
      <Toolbar.Root orientation={toolbarOrientation}>
        <Toolbar.Separator />
      </Toolbar.Root>
    ));

    expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', separatorOrientation);
  });

  it('allows its orientation to be overridden', () => {
    render(() => (
      <Toolbar.Root orientation="horizontal">
        <Toolbar.Separator orientation="horizontal" />
      </Toolbar.Root>
    ));

    expect(screen.getByRole('separator')).toHaveAttribute('aria-orientation', 'horizontal');
  });

  it('throws a descriptive error when rendered outside Toolbar.Root', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(() => <Toolbar.Separator />)).toThrow(
        'ToolbarRootContext is missing. Toolbar parts must be placed within <Toolbar.Root>.',
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
