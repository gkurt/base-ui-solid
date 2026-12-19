// Port of packages/react/src/menu/arrow/MenuArrow.test.tsx
// The direct checks of the ref and the rendered element stay alongside `describeConformance`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Menu } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Menu.Arrow />', () => {
  describeConformance((props) => <Menu.Arrow {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <Menu.Root open>
          <Menu.Portal>
            <Menu.Positioner>
              <Menu.Popup>{node()}</Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ));
    },
  }));

  it('renders a hidden div inside the popup and forwards its ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner>
            <Menu.Popup>
              <Menu.Arrow data-testid="arrow" ref={(node: HTMLDivElement) => (element = node)} />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const arrow = screen.getByTestId('arrow');
    expect(element).toBe(arrow);
    expect(arrow).toBeInstanceOf(HTMLDivElement);
    expect(arrow).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('menu')).toContainElement(arrow);
  });

  it('exposes the side and alignment of the positioner', () => {
    render(() => (
      <Menu.Root open>
        <Menu.Portal>
          <Menu.Positioner side="top" align="start">
            <Menu.Popup>
              <Menu.Arrow data-testid="arrow" />
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ));

    const arrow = screen.getByTestId('arrow');
    expect(arrow).toHaveAttribute('data-side', 'top');
    expect(arrow).toHaveAttribute('data-align', 'start');
    expect(arrow).toHaveAttribute('data-open');
  });
});
