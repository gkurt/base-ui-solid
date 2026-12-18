import { fireEvent, render } from '@solidjs/testing-library';
import { describe, expect, it, vi } from 'vitest';
import { Tabs } from './index';

describe('Tabs', () => {
  const Demo = (p: { onValueChange?: any; activateOnFocus?: boolean; keepMounted?: boolean }) => (
    <Tabs.Root defaultValue="one" onValueChange={p.onValueChange}>
      <Tabs.List activateOnFocus={p.activateOnFocus}>
        <Tabs.Tab value="one">One</Tabs.Tab>
        <Tabs.Tab value="two">Two</Tabs.Tab>
        <Tabs.Tab value="three" disabled>
          Three
        </Tabs.Tab>
        <Tabs.Indicator data-testid="indicator" />
      </Tabs.List>
      <Tabs.Panel value="one">Panel one</Tabs.Panel>
      <Tabs.Panel value="two" keepMounted={p.keepMounted}>
        Panel two
      </Tabs.Panel>
    </Tabs.Root>
  );

  it('selects tabs and wires aria', () => {
    const onValueChange = vi.fn();
    const { getByText, queryByText, getByRole } = render(() => <Demo onValueChange={onValueChange} />);
    expect(getByRole('tablist')).toBeInTheDocument();
    const one = getByText('One');
    expect(one).toHaveAttribute('aria-selected', 'true');
    expect(one).toHaveAttribute('data-active');
    expect(one).toHaveAttribute('aria-controls', getByText('Panel one').id);
    expect(getByText('Panel one')).toHaveAttribute('aria-labelledby', one.id);
    expect(queryByText('Panel two')).toBeNull();
    fireEvent.click(getByText('Two'));
    expect(onValueChange).toHaveBeenCalledWith('two', expect.objectContaining({ activationDirection: 'right' }));
    expect(getByText('Panel two')).toBeVisible();
    expect(queryByText('Panel one')).toBeNull();
    expect(getByText('Two').closest('[data-activation-direction]')).toHaveAttribute('data-activation-direction', 'right');
  });

  it('ignores disabled tabs and roves focus', () => {
    const { getByText } = render(() => <Demo />);
    fireEvent.click(getByText('Three'));
    expect(getByText('Three')).toHaveAttribute('aria-selected', 'false');
    expect(getByText('One')).toHaveAttribute('tabindex', '0');
    expect(getByText('Two')).toHaveAttribute('tabindex', '-1');
    getByText('One').focus();
    fireEvent.keyDown(getByText('One'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(getByText('Two'));
    // manual activation by default
    expect(getByText('One')).toHaveAttribute('aria-selected', 'true');
  });

  it('activateOnFocus selects on arrow navigation', () => {
    const { getByText } = render(() => <Demo activateOnFocus />);
    getByText('One').focus();
    fireEvent.keyDown(getByText('One'), { key: 'ArrowRight' });
    expect(getByText('Two')).toHaveAttribute('aria-selected', 'true');
  });

  it('keepMounted keeps hidden panels and renders the indicator with CSS vars', () => {
    const { getByText, getByTestId } = render(() => <Demo keepMounted />);
    expect(getByText('Panel two')).toHaveAttribute('hidden');
    expect(getByTestId('indicator').getAttribute('style')).toContain('--active-tab-width');
  });

  it('defaults tab and panel values to their index', () => {
    const { getByText, queryByText } = render(() => (
      <Tabs.Root>
        <Tabs.List>
          <Tabs.Tab>A</Tabs.Tab>
          <Tabs.Tab>B</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel>PA</Tabs.Panel>
        <Tabs.Panel>PB</Tabs.Panel>
      </Tabs.Root>
    ));
    expect(getByText('PA')).toBeInTheDocument();
    fireEvent.click(getByText('B'));
    expect(getByText('PB')).toBeInTheDocument();
    expect(queryByText('PA')).toBeNull();
  });
});
