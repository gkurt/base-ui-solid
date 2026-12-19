// Port of packages/react/src/accordion/panel/AccordionPanel.test.tsx
// Solid: rendered with `test-utils`; style keys are CSS property names. The basic element/ref
// check stays alongside `describeConformance`. Dropped: the `React.Activity` case, and the
// browser-only "CSS transitions" case (jsdom runs no transitions or `getAnimations`; the
// collapsible panel tests cover the transition phases with jsdom stubs).
// The server-rendering case becomes a client render that starts open.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, flush, render, screen } from 'test-utils';
import { Accordion } from '..';
import { describeConformance } from '../../../test/describeConformance';

const PANEL_CONTENT = 'This is panel content';

describe('<Accordion.Panel />', () => {
  describeConformance((props) => <Accordion.Panel keepMounted {...props} />, () => ({
    render: (node) =>
      render(() => (
        <Accordion.Root>
          <Accordion.Item>{node()}</Accordion.Item>
        </Accordion.Root>
      )),
    refInstanceof: window.HTMLDivElement,
  }));

  it('renders a div and forwards the ref', () => {
    let element: HTMLDivElement | undefined;
    render(() => (
      <Accordion.Root>
        <Accordion.Item>
          <Accordion.Panel keepMounted data-testid="panel" ref={(el) => (element = el)} />
        </Accordion.Item>
      </Accordion.Root>
    ));
    expect(screen.getByTestId('panel').tagName).toBe('DIV');
    expect(element).toBe(screen.getByTestId('panel'));
  });

  it('warns when a panel enables hiddenUntilFound and disables keepMounted', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      render(() => (
        <Accordion.Root>
          <Accordion.Item>
            <Accordion.Panel hiddenUntilFound keepMounted={false}>
              {PANEL_CONTENT}
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      expect(warnSpy).toHaveBeenCalledWith(
        'Base UI: The `keepMounted={false}` prop on an `Accordion.Panel` is ignored when `hiddenUntilFound` is enabled on the panel or root, since the panel must remain mounted while closed.',
      );
      expect(screen.getByText(PANEL_CONTENT).getAttribute('hidden')).toBe('until-found');
    } finally {
      warnSpy.mockRestore();
    }
  });

  describe('initially open', () => {
    it('suppresses the initial keyframe animation from inline styles when rendered open', () => {
      render(() => (
        <Accordion.Root defaultValue={[0]}>
          <Accordion.Item value={0}>
            <Accordion.Header>
              <Accordion.Trigger>Trigger</Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel
              data-testid="panel"
              style={{
                'animation-duration': '100ms',
                'animation-name': 'panel-slide-down',
                'animation-timing-function': 'linear',
              }}
            >
              {PANEL_CONTENT}
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      const panel = screen.getByTestId('panel');

      expect(panel.style.animationName).toBe('none');
      expect(panel.style.animationDuration).toBe('100ms');
    });
  });

  it('sets the size CSS variables', () => {
    render(() => (
      <Accordion.Root defaultValue={[0]}>
        <Accordion.Item value={0}>
          <Accordion.Panel data-testid="panel">{PANEL_CONTENT}</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const panel = screen.getByTestId('panel');
    expect(panel.style.getPropertyValue('--accordion-panel-height')).not.toBe('');
    expect(panel.style.getPropertyValue('--accordion-panel-width')).not.toBe('');
  });

  it('passes root keepMounted to closed panels', () => {
    render(() => (
      <Accordion.Root keepMounted>
        <Accordion.Item value={0}>
          <Accordion.Header>
            <Accordion.Trigger>Trigger</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>{PANEL_CONTENT}</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    expect(screen.getByText(PANEL_CONTENT)).toHaveAttribute('hidden');
  });

  it('passes root hiddenUntilFound to closed panels and allows panel overrides', () => {
    render(() => (
      <Accordion.Root hiddenUntilFound keepMounted>
        <Accordion.Item value={0}>
          <Accordion.Header>
            <Accordion.Trigger>Trigger 1</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>{PANEL_CONTENT}</Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value={1}>
          <Accordion.Header>
            <Accordion.Trigger>Trigger 2</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel hiddenUntilFound={false} keepMounted={false}>
            Overridden panel
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    expect(screen.getByText(PANEL_CONTENT).getAttribute('hidden')).toBe('until-found');
    expect(screen.queryByText('Overridden panel')).toBe(null);
  });

  // Solid: not an upstream case; the jsdom-observable part of the browser-only transition case.
  it('closes the previous panel when switching items with keepMounted', () => {
    render(() => (
      <Accordion.Root defaultValue={[0]}>
        <Accordion.Item value={0}>
          <Accordion.Header>
            <Accordion.Trigger>Trigger 1</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel data-testid="panel-1" keepMounted>
            First panel
          </Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value={1}>
          <Accordion.Header>
            <Accordion.Trigger>Trigger 2</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel data-testid="panel-2" keepMounted>
            Second panel
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const panel1 = screen.getByTestId('panel-1');
    const panel2 = screen.getByTestId('panel-2');
    expect(panel1).toHaveAttribute('data-open');
    expect(panel2).toHaveAttribute('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Trigger 2' }));
    flush();

    expect(panel2).toHaveAttribute('data-open');
    expect(panel2).not.toHaveAttribute('hidden');
    expect(panel1).toHaveAttribute('data-closed');
    expect(panel1).toHaveAttribute('hidden');
  });
});
