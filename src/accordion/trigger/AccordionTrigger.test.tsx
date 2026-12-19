// Port of packages/react/src/accordion/trigger/AccordionTrigger.test.tsx
// Solid: rendered with `test-utils`; React-element `render` props become render functions, and
// `user.keyboard('[Tab]')` becomes a tabindex check (jsdom has no tab navigation). The basic
// element/ref check stays alongside `describeConformance`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Accordion } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Accordion.Trigger />', () => {
  describeConformance((props) => <Accordion.Trigger {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render: (node) =>
      render(() => (
        <Accordion.Root>
          <Accordion.Item>{node()}</Accordion.Item>
        </Accordion.Root>
      )),
  }));

  it('renders a button and forwards the ref', () => {
    let element: HTMLButtonElement | undefined;
    render(() => (
      <Accordion.Root>
        <Accordion.Item>
          <Accordion.Trigger ref={(el) => (element = el)}>Trigger</Accordion.Trigger>
        </Accordion.Item>
      </Accordion.Root>
    ));
    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger.tagName).toBe('BUTTON');
    expect(trigger).toHaveAttribute('type', 'button');
    expect(element).toBe(trigger);
  });

  it('renders the disabled attribute when disabled', () => {
    render(() => (
      <Accordion.Root>
        <Accordion.Item disabled>
          <Accordion.Header>
            <Accordion.Trigger>Trigger</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>Panel</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toBeDisabled();
    expect(trigger).not.toHaveAttribute('aria-disabled');
  });

  it('adds data-disabled when only the trigger is disabled', () => {
    render(() => (
      <Accordion.Root>
        <Accordion.Item>
          <Accordion.Header>
            <Accordion.Trigger disabled>Trigger</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>Panel</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    expect(screen.getByRole('button', { name: 'Trigger' })).toHaveAttribute('data-disabled');
  });

  it('removes a disabled non-native trigger from the tab order', () => {
    render(() => (
      <Accordion.Root>
        <Accordion.Item disabled>
          <Accordion.Header>
            <Accordion.Trigger nativeButton={false} render={(props) => <span {...props} />}>
              Trigger
            </Accordion.Trigger>
          </Accordion.Header>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'Trigger' });
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toHaveAttribute('tabindex', '-1');
    expect(trigger).not.toHaveAttribute('disabled');
  });

  it('keeps a non-native trigger tabbable', () => {
    render(() => (
      <Accordion.Root>
        <Accordion.Item>
          <Accordion.Header>
            <Accordion.Trigger nativeButton={false} render={(props) => <span {...props} />}>
              Trigger
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>Panel</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    expect(screen.getByRole('button', { name: 'Trigger' })).toHaveAttribute('tabindex', '0');
  });

  it('does not render the root value as data-value', () => {
    render(() => (
      <Accordion.Root value={['a', 'b']} multiple>
        <Accordion.Item value="a">
          <Accordion.Header>
            <Accordion.Trigger>header a</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>panel a</Accordion.Panel>
        </Accordion.Item>
        <Accordion.Item value="b">
          <Accordion.Header>
            <Accordion.Trigger>header b</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>panel b</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const triggers = screen.getAllByRole('button');
    expect(triggers[0]).not.toHaveAttribute('data-value');
    expect(triggers[1]).not.toHaveAttribute('data-value');
  });

  it('renders data-index on every trigger including the first', () => {
    render(() => (
      <Accordion.Root>
        <Accordion.Item>
          <Accordion.Header>
            <Accordion.Trigger>first</Accordion.Trigger>
          </Accordion.Header>
        </Accordion.Item>
        <Accordion.Item>
          <Accordion.Header>
            <Accordion.Trigger>second</Accordion.Trigger>
          </Accordion.Header>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const triggers = screen.getAllByRole('button');
    expect(triggers[0]).toHaveAttribute('data-index', '0');
    expect(triggers[1]).toHaveAttribute('data-index', '1');
  });

  it('keeps data-panel-open instead of data-open', () => {
    render(() => (
      <Accordion.Root value={['a']}>
        <Accordion.Item value="a">
          <Accordion.Header>
            <Accordion.Trigger>header a</Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel>panel a</Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>
    ));

    const trigger = screen.getByRole('button', { name: 'header a' });
    expect(trigger).toHaveAttribute('data-panel-open');
    expect(trigger).not.toHaveAttribute('data-open');
  });

  // Solid: upstream reads the id from a React `render` element. Solid render callbacks are opaque
  // (see `internals/resolveRenderedId.ts`), so they must use the id they are passed; the cases
  // check that the `id` prop reaches a render callback and labels the panel.
  describe('prop: render', () => {
    it('labels the panel with the id passed to the render callback', () => {
      render(() => (
        <Accordion.Root defaultValue={['one']}>
          <Accordion.Item value="one">
            <Accordion.Header>
              <Accordion.Trigger id="custom" render={(props) => <button {...props} />}>
                Trigger
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>Panel</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      expect(screen.getByRole('button', { name: 'Trigger' })).toHaveAttribute('id', 'custom');
      expect(screen.getByText('Panel')).toHaveAttribute('aria-labelledby', 'custom');
    });

    it('uses the generated id when the id prop is empty', () => {
      render(() => (
        <Accordion.Root defaultValue={['one']}>
          <Accordion.Item value="one">
            <Accordion.Header>
              <Accordion.Trigger id="" render={(props) => <button {...props} />}>
                Trigger
              </Accordion.Trigger>
            </Accordion.Header>
            <Accordion.Panel>Panel</Accordion.Panel>
          </Accordion.Item>
        </Accordion.Root>
      ));

      expect(screen.getByText('Panel')).toHaveAttribute(
        'aria-labelledby',
        screen.getByRole('button', { name: 'Trigger' }).id,
      );
    });
  });
});
