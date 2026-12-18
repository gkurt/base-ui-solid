import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it } from 'vitest';
import { ScrollArea } from './index';

function fakeLayout(el: HTMLElement, m: { clientHeight: number; scrollHeight: number; clientWidth: number; scrollWidth: number }) {
  for (const [k, v] of Object.entries(m)) Object.defineProperty(el, k, { configurable: true, value: v });
}

describe('ScrollArea', () => {
  it('detects overflow and updates state on scroll', () => {
    const { getByTestId, queryByTestId } = render(() => (
      <ScrollArea.Root data-testid="root">
        <ScrollArea.Viewport data-testid="viewport">
          <ScrollArea.Content>content</ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar data-testid="bar">
          <ScrollArea.Thumb data-testid="thumb" />
        </ScrollArea.Scrollbar>
        <ScrollArea.Corner data-testid="corner" />
      </ScrollArea.Root>
    ));
    const root = getByTestId('root');
    const viewport = getByTestId('viewport');
    expect(queryByTestId('bar')).toBeNull();
    fakeLayout(viewport, { clientHeight: 100, scrollHeight: 400, clientWidth: 100, scrollWidth: 100 });
    viewport.scrollTop = 150;
    fireEvent.scroll(viewport);
    expect(root).toHaveAttribute('data-has-overflow-y');
    expect(root).not.toHaveAttribute('data-has-overflow-x');
    expect(root).toHaveAttribute('data-scrolling');
    expect(root).toHaveAttribute('data-overflow-y-start');
    expect(root).toHaveAttribute('data-overflow-y-end');
    expect(getByTestId('bar')).toHaveAttribute('data-orientation', 'vertical');
    expect(getByTestId('thumb')).toBeInTheDocument();
    expect(viewport).toHaveAttribute('tabindex', '0');
    expect(queryByTestId('corner')).toBeNull();
  });
});
