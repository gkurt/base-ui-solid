// Port of packages/react/src/button/Button.test.tsx
// Solid: rendered with `test-utils`; React-element `render` props become render functions and
// `useState` becomes a signal. `user.keyboard('[Tab]')` becomes `focus()` plus a tabindex /
// `disabled` check (jsdom has no tab navigation), `user.click` becomes pointer, mouse and click
// events, and keys are dispatched with `fireEvent` (jsdom does not turn keys on a native button
// into clicks; Base UI handles keys on custom elements itself). The basic element/ref check stays
// alongside `describeConformance`. Dropped: the browser-only hover case.
import { describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, flush, render, screen, waitFor } from 'test-utils';
import { Button, ButtonDataAttributes } from '.';
import { describeConformance } from '../../test/describeConformance';

function userClick(element: Element) {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
  flush();
}

function press(element: Element, key: string, init: KeyboardEventInit = {}) {
  fireEvent.keyDown(element, { key, ...init });
  fireEvent.keyUp(element, { key, ...init });
  flush();
}

function isFocusable(element: HTMLElement) {
  return !element.hasAttribute('disabled') && element.tabIndex >= 0;
}

describe('<Button />', () => {
  describeConformance((props) => <Button {...props} />, () => ({
    render,
    refInstanceof: window.HTMLButtonElement,
    button: true,
  }));

  it('renders a button and forwards the ref', () => {
    let element: HTMLButtonElement | undefined;
    render(() => <Button ref={(el) => (element = el)}>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    expect(element).toBe(button);
  });

  describe('prop: nativeButton', () => {
    it('custom link element: Space activates the link without scrolling the page', async () => {
      const handleClick = vi.fn();

      render(() => (
        <Button
          nativeButton={false}
          render={(props) => <a {...props} href="#target" />}
          onClick={handleClick}
        >
          Go
        </Button>
      ));

      const link = screen.getByRole('button', { name: 'Go' });
      expect(link.tagName).toBe('A');

      link.focus();
      expect(link).toHaveFocus();

      // `fireEvent` returns false when `preventDefault()` was called, i.e. no page scroll.
      expect(fireEvent.keyDown(link, { key: ' ' })).toBe(false);
      fireEvent.keyUp(link, { key: ' ' });

      expect(handleClick).toHaveBeenCalledTimes(1);
      await waitFor(() => {
        expect(window.location.hash).toBe('#target');
      });
    });

    it('custom element: applies button semantics and dispatches real clicks from keyboard activation', () => {
      const handleClick = vi.fn();
      const handleRenderClick = vi.fn();
      const handleCaptureClick = vi.fn();
      const handleAncestorClick = vi.fn();

      render(() => (
        <div onClick={handleAncestorClick}>
          <Button
            nativeButton={false}
            render={(props) => (
              <span
                ref={(el) => el.addEventListener('click', handleCaptureClick, true)}
                {...props}
                onClick={(event) => {
                  handleRenderClick(event);
                  (props.onClick as (event: MouseEvent) => void)?.(event);
                }}
              />
            )}
            onClick={handleClick}
          >
            Save
          </Button>
        </div>
      ));

      const button = screen.getByRole('button', { name: 'Save' });

      expect(button.tagName).toBe('SPAN');
      expect(button).toHaveAttribute('role', 'button');
      expect(button).toHaveAttribute('tabindex', '0');

      button.focus();
      expect(button).toHaveFocus();

      press(button, 'Enter');
      press(button, ' ');

      expect(handleCaptureClick).toHaveBeenCalledTimes(2);
      expect(handleRenderClick).toHaveBeenCalledTimes(2);
      expect(handleClick).toHaveBeenCalledTimes(2);
      expect(handleAncestorClick).toHaveBeenCalledTimes(2);
    });

    it('custom element: keyboard activation clicks carry modifier key state', () => {
      const handleClick = vi.fn();

      render(() => (
        <Button nativeButton={false} render={(props) => <span {...props} />} onClick={handleClick}>
          Save
        </Button>
      ));

      const button = screen.getByRole('button', { name: 'Save' });

      button.focus();
      expect(button).toHaveFocus();

      press(button, 'Enter', { shiftKey: true });

      expect(handleClick).toHaveBeenCalledTimes(1);
      expect(handleClick.mock.calls[0][0].shiftKey).toBe(true);
    });
  });

  describe('prop: disabled', () => {
    it('native button: uses the disabled attribute and is not focusable', () => {
      const handleClick = vi.fn();
      const handleMouseDown = vi.fn();
      const handlePointerDown = vi.fn();
      const handleKeyDown = vi.fn();

      render(() => (
        <Button
          disabled
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onPointerDown={handlePointerDown}
          onKeyDown={handleKeyDown}
        />
      ));

      const button = screen.getByRole('button');

      expect(button).toHaveAttribute('disabled');
      expect(button).toHaveAttribute(ButtonDataAttributes.disabled);
      expect(button).not.toHaveAttribute('aria-disabled');
      expect(isFocusable(button)).toBe(false);

      // A disabled native button receives no user events at all, so none are dispatched here
      // (jsdom would still dispatch synthetic ones).
      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleMouseDown.mock.calls.length).toBe(0);
      expect(handlePointerDown.mock.calls.length).toBe(0);
      expect(handleKeyDown.mock.calls.length).toBe(0);
    });

    it('custom element: applies aria-disabled and is not focusable', () => {
      const handleClick = vi.fn();
      const handleMouseDown = vi.fn();
      const handlePointerDown = vi.fn();
      const handleKeyDown = vi.fn();

      render(() => (
        <Button
          disabled
          nativeButton={false}
          render={(props) => <span {...props} />}
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onPointerDown={handlePointerDown}
          onKeyDown={handleKeyDown}
        />
      ));

      const button = screen.getByRole('button');

      expect(button).not.toHaveAttribute('disabled');
      expect(button).toHaveAttribute(ButtonDataAttributes.disabled);
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAttribute('tabindex', '-1');
      expect(isFocusable(button)).toBe(false);

      userClick(button);
      press(button, ' ');
      press(button, 'Enter');

      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleMouseDown.mock.calls.length).toBe(0);
      expect(handlePointerDown.mock.calls.length).toBe(0);
      expect(handleKeyDown.mock.calls.length).toBe(0);
    });
  });

  describe('prop: focusableWhenDisabled', () => {
    it('native button: prevents interactions but remains focusable', () => {
      const handleClick = vi.fn();
      const handleMouseDown = vi.fn();
      const handlePointerDown = vi.fn();
      const handleKeyDown = vi.fn();

      render(() => (
        <Button
          disabled
          focusableWhenDisabled
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onPointerDown={handlePointerDown}
          onKeyDown={handleKeyDown}
        />
      ));

      const button = screen.getByRole('button');

      expect(button).not.toHaveAttribute('disabled');
      expect(button).toHaveAttribute(ButtonDataAttributes.disabled);
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAttribute('tabindex', '0');

      button.focus();
      expect(button).toHaveFocus();

      userClick(button);
      press(button, ' ');
      press(button, 'Enter');

      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleMouseDown.mock.calls.length).toBe(0);
      expect(handlePointerDown.mock.calls.length).toBe(0);
      expect(handleKeyDown.mock.calls.length).toBe(0);
    });

    it('keeps focus and suppresses interactions after becoming disabled', () => {
      const handleClick = vi.fn();

      function TestButton() {
        const [disabled, setDisabled] = createSignal(false);

        return (
          <Button
            disabled={disabled()}
            focusableWhenDisabled
            onClick={(event) => {
              handleClick(event);
              setDisabled(true);
            }}
          >
            Save
          </Button>
        );
      }

      render(() => <TestButton />);

      const button = screen.getByRole('button', { name: 'Save' });

      button.focus();
      expect(button).toHaveFocus();

      userClick(button);

      expect(handleClick).toHaveBeenCalledTimes(1);
      expect(button).toHaveFocus();
      expect(button).toHaveAttribute('aria-disabled', 'true');

      userClick(button);
      press(button, 'Enter');
      press(button, ' ');

      expect(handleClick).toHaveBeenCalledTimes(1);
      expect(button).toHaveFocus();
    });

    it('custom element: prevents interactions but remains focusable', () => {
      const handleClick = vi.fn();
      const handleMouseDown = vi.fn();
      const handlePointerDown = vi.fn();
      const handleKeyDown = vi.fn();

      render(() => (
        <Button
          disabled
          focusableWhenDisabled
          nativeButton={false}
          render={(props) => <span {...props} />}
          onClick={handleClick}
          onMouseDown={handleMouseDown}
          onPointerDown={handlePointerDown}
          onKeyDown={handleKeyDown}
        />
      ));

      const button = screen.getByRole('button');

      expect(button).not.toHaveAttribute('disabled');
      expect(button).toHaveAttribute(ButtonDataAttributes.disabled);
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAttribute('tabindex', '0');

      button.focus();
      expect(button).toHaveFocus();

      userClick(button);
      press(button, ' ');
      press(button, 'Enter');

      expect(handleClick.mock.calls.length).toBe(0);
      expect(handleMouseDown.mock.calls.length).toBe(0);
      expect(handlePointerDown.mock.calls.length).toBe(0);
      expect(handleKeyDown.mock.calls.length).toBe(0);
    });
  });
});
