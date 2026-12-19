// Port of packages/react/src/avatar/root/AvatarRoot.test.tsx
// Solid: `describeConformance` (React conformance suite) is replaced by the basic checks it makes.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Avatar } from '..';

describe('<Avatar.Root />', () => {
  it('renders a span and forwards the ref', () => {
    let element: HTMLSpanElement | undefined;
    render(() => <Avatar.Root data-testid="root" ref={(el) => (element = el)} />);
    const root = screen.getByTestId('root');
    expect(root.tagName).toBe('SPAN');
    expect(element).toBe(root);
    // `imageLoadingStatus` is not mapped to a data attribute.
    expect(root).not.toHaveAttribute('data-imageloadingstatus');
  });

  it('supports class and style callbacks and a render function', () => {
    render(() => (
      <Avatar.Root
        class={(state) => `status-${state.imageLoadingStatus}`}
        style={{ color: 'red' }}
        render={(props) => <div {...props} data-testid="root" />}
      />
    ));
    const root = screen.getByTestId('root');
    expect(root.tagName).toBe('DIV');
    expect(root).toHaveClass('status-idle');
    expect(root).toHaveStyle({ color: 'rgb(255, 0, 0)' });
  });

  it('throws when parts are rendered outside a Root', () => {
    expect(() => render(() => <Avatar.Fallback />)).toThrow(
      'AvatarRootContext is missing. Avatar parts must be placed within <Avatar.Root>.',
    );
  });
});
