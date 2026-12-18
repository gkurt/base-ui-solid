// Solid-only test: upstream has no unit test for InternalBackdrop (it is covered by the modal
// popup tests).
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { InternalBackdrop } from './InternalBackdrop';

describe('InternalBackdrop', () => {
  it('renders a fixed, inert presentation layer and forwards props and ref', () => {
    let refElement: HTMLDivElement | undefined;
    render(() => (
      <InternalBackdrop
        data-testid="backdrop"
        ref={(element: HTMLDivElement) => {
          refElement = element;
        }}
      />
    ));

    const backdrop = screen.getByTestId('backdrop');
    expect(refElement).toBe(backdrop);
    expect(backdrop).toHaveAttribute('role', 'presentation');
    expect(backdrop).toHaveAttribute('data-base-ui-inert', '');
    expect(backdrop.style.position).toBe('fixed');
    expect(backdrop.style.getPropertyValue('clip-path')).toBe('');
  });

  it('cuts the given element out of the backdrop', () => {
    const cutout = document.createElement('div');
    cutout.getBoundingClientRect = () => new DOMRect(10, 20, 30, 40);
    render(() => <InternalBackdrop data-testid="backdrop" cutout={cutout} />);

    // The CSSOM normalizes the separators.
    expect(
      screen.getByTestId('backdrop').style.getPropertyValue('clip-path').replace(/,\s*/g, ','),
    ).toBe(
      'polygon(0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,10px 20px,10px 60px,40px 60px,40px 20px,10px 20px)',
    );
  });
});
