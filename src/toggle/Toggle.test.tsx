// Port of packages/react/src/toggle/Toggle.test.tsx
// Solid: rendered with `test-utils`; `act` becomes a `flush()`. Composite props arrive as
// `tabindex` (lowercase).
import { describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { flush, render, screen } from 'test-utils';
import { Toggle } from '.';
import { ToggleGroup } from '../toggle-group/ToggleGroup';
import { describeConformance } from '../../test/describeConformance';

describe('<Toggle />', () => {
  describeConformance((props) => <Toggle {...props} />, () => ({
    refInstanceof: window.HTMLButtonElement,
    testRenderPropWith: 'button',
    button: true,
    render,
  }));

  describe('pressed state', () => {
    it('controlled', () => {
      function App() {
        const [pressed, setPressed] = createSignal(false);
        return (
          <div>
            <input type="checkbox" checked={pressed()} onChange={() => setPressed(!pressed())} />
            <Toggle pressed={pressed()} />;
          </div>
        );
      }

      render(() => <App />);
      const checkbox = screen.getByRole('checkbox');
      const button = screen.getByRole('button');

      expect(button).toHaveAttribute('aria-pressed', 'false');
      checkbox.click();
      flush();

      expect(button).toHaveAttribute('aria-pressed', 'true');

      checkbox.click();
      flush();

      expect(button).toHaveAttribute('aria-pressed', 'false');
    });

    it('uncontrolled', () => {
      render(() => <Toggle defaultPressed={false} />);

      const button = screen.getByRole('button');

      expect(button).toHaveAttribute('aria-pressed', 'false');
      button.click();
      flush();

      expect(button).toHaveAttribute('aria-pressed', 'true');

      button.click();
      flush();

      expect(button).toHaveAttribute('aria-pressed', 'false');
    });
  });

  describe('prop: onPressedChange', () => {
    it('is called when the pressed state changes', () => {
      const handlePressed = vi.fn();

      render(() => <Toggle defaultPressed={false} onPressedChange={handlePressed} />);

      const button = screen.getByRole('button');

      button.click();
      flush();

      expect(handlePressed.mock.calls.length).toBe(1);
      expect(handlePressed.mock.calls[0][0]).toBe(true);
    });

    it('does not change the pressed state when the event is canceled', () => {
      render(() => (
        <Toggle
          defaultPressed={false}
          onPressedChange={(_pressed, eventDetails) => {
            eventDetails.cancel();
          }}
        />
      ));

      const button = screen.getByRole('button');

      button.click();
      flush();

      expect(button).toHaveAttribute('aria-pressed', 'false');
    });

    it('canceling in a grouped Toggle prevents the group value from changing', () => {
      const onValueChange = vi.fn();

      render(() => (
        <ToggleGroup onValueChange={onValueChange}>
          <Toggle
            value="one"
            onPressedChange={(_pressed, eventDetails) => {
              eventDetails.cancel();
            }}
          />
          <Toggle value="two" />
        </ToggleGroup>
      ));

      const [button1] = screen.getAllByRole('button');

      button1.click();
      flush();

      expect(button1).toHaveAttribute('aria-pressed', 'false');
      expect(onValueChange.mock.calls.length).toBe(0);
    });
  });

  describe('prop: disabled', () => {
    it('disables the component', () => {
      const handlePressed = vi.fn();
      render(() => <Toggle disabled onPressedChange={handlePressed} />);

      const button = screen.getByRole('button');

      expect(button).toHaveAttribute('disabled');
      expect(button).toHaveAttribute('data-disabled');
      expect(button).toHaveAttribute('aria-pressed', 'false');

      button.click();
      flush();

      expect(handlePressed.mock.calls.length).toBe(0);
      expect(button).toHaveAttribute('aria-pressed', 'false');
    });
  });

  describe('prop: render', () => {
    it('should pass composite props', () => {
      const renderSpy = vi.fn();

      render(() => (
        <ToggleGroup defaultValue={['left']}>
          <Toggle
            value="left"
            render={(props) => {
              renderSpy(props);
              return <button type="button" {...props} />;
            }}
          />
        </ToggleGroup>
      ));

      expect(renderSpy.mock.lastCall?.[0].tabindex).toBe(0);
    });
  });
});
