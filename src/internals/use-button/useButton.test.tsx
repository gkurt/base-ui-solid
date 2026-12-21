// Port of packages/react/src/internals/use-button/useButton.test.tsx
// Solid: test components spread `getButtonProps(props)` on the element and pass `disabled` to the
// hook through a getter (upstream destructures it). `act` is a flush; `rerender` with a new `key`
// remounts the button through a keyed `<Show>`. The props spell `tabIndex` as `tabindex`, the
// attribute name Solid uses.
// 'server-side rendering' renders useButton.fixtures.tsx on the server.
import { expect, vi, describe, it, afterEach } from 'vitest';
import { createSignal, omit, Show, untrack } from 'solid-js';
import { Portal } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { fireEvent, flush, isJSDOM, render, renderToString, screen } from 'test-utils';
import { NativeTestButton, NonNativeTestButton } from './useButton.fixtures';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { useButton } from './useButton';
import { CompositeRoot } from '../composite/root/CompositeRoot';

// Solid: test components take loose props, as upstream passes React's camelCase `tabIndex`.
type TestProps = Record<string, any>;

describe('useButton', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const focusElement = async (element: HTMLElement) => {
    element.focus();
    flush();
  };

  describe('non-native button', () => {
    describe('keyboard interactions', () => {
      it.each([{ key: 'Enter' }, { key: 'Space' }])(
        'can be activated with $key key',
        async ({ key }) => {
          const clickSpy = vi.fn();

          function Button(props: TestProps) {
            const { getButtonProps } = useButton({
              native: false,
            });

            return <span {...getButtonProps(props)} />;
          }

          const user = userEvent.setup();
          render(() => <Button onClick={clickSpy} />);

          const button = screen.getByRole('button');

          await user.keyboard('[Tab]');
          expect(button).toHaveFocus();

          await user.keyboard(`[${key}]`);
          expect(clickSpy).toHaveBeenCalledTimes(1);
        },
      );

      it('does not set a type prop', async () => {
        let buttonProps: Record<string, unknown> | undefined = undefined;

        function Button() {
          const { getButtonProps } = useButton({ native: false });
          buttonProps = getButtonProps();
          return <span {...buttonProps} />;
        }

        render(() => <Button />);
        // Solid: `toHaveProperty` reads `getOwnPropertyDescriptor`, which the mergeProps proxy
        // answers for any key; `in` checks the merged key set.
        expect('type' in buttonProps!).toBe(false);
      });

      it.skipIf(isJSDOM)(
        'can be activated with Enter when the keyboard event originates inside a shadow root',
        async () => {
          const clickSpy = vi.fn();

          function Button(props: TestProps) {
            const { getButtonProps, buttonRef } = useButton({
              native: false,
            });
            const hostRef = { current: null as HTMLSpanElement | null };
            const mergedRef = useMergedRefs<HTMLSpanElement>(hostRef, buttonRef as any);

            const handleRef = (node: HTMLSpanElement | null) => {
              mergedRef?.(node as HTMLSpanElement);

              if (!node || node.shadowRoot) {
                return;
              }

              const shadowRoot = node.attachShadow({ mode: 'open' });
              const inner = document.createElement('span');
              inner.tabIndex = 0;
              shadowRoot.appendChild(inner);
            };

            return <span {...getButtonProps({ ...props, ref: handleRef } as any)} />;
          }

          render(() => <Button onClick={clickSpy} />);

          const host = screen.getByRole('button');
          const inner = host.shadowRoot?.querySelector('span');

          expect(inner).toBeTruthy();

          if (!inner) {
            return;
          }

          (inner as HTMLElement).focus();
          flush();

          inner.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Enter',
              bubbles: true,
              composed: true,
            }),
          );
          flush();

          expect(clickSpy).toHaveBeenCalledTimes(1);
        },
      );
    });
  });

  describe('param: focusableWhenDisabled', () => {
    it('allows disabled buttons to be focused', async () => {
      function TestButton(props: TestProps) {
        const otherProps = omit(props, 'disabled');
        const { getButtonProps } = useButton({
          get disabled() {
            return props.disabled;
          },
          focusableWhenDisabled: true,
        });

        return <button {...getButtonProps(otherProps)} />;
      }
      render(() => <TestButton disabled />);
      const button = screen.getByRole('button');
      await focusElement(button);
      expect(button).toHaveFocus();
    });

    it('force overrides disabled attribute when put in a composite', async () => {
      function TestButton() {
        const { getButtonProps, buttonRef } = useButton({
          disabled: true,
          focusableWhenDisabled: true,
        });
        return <button ref={buttonRef} {...getButtonProps({ disabled: true })} />;
      }

      const [buttonKey, setButtonKey] = createSignal<string | undefined>(undefined);
      render(() => (
        <CompositeRoot>
          <Show when={buttonKey() ?? 'initial'} keyed>
            {(_key) => <TestButton />}
          </Show>
        </CompositeRoot>
      ));

      async function verify() {
        const button = screen.getByRole('button');
        await focusElement(button);
        expect(button).toHaveFocus();
      }

      await verify();

      // Ensure it works after ref change
      setButtonKey('rerender');
      flush();
      await verify();
    });

    it('prevents interactions except focus and blur', async () => {
      const handleClick = vi.fn();
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleFocus = vi.fn();
      const handleBlur = vi.fn();

      function TestButton(props: TestProps) {
        const otherProps = omit(props, 'disabled');
        const { getButtonProps } = useButton({
          get disabled() {
            return props.disabled;
          },
          focusableWhenDisabled: true,
          native: false,
        });

        return <span {...getButtonProps(otherProps)} />;
      }

      const user = userEvent.setup();
      render(() => (
        <TestButton
          disabled
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onFocus={handleFocus}
          onBlur={handleBlur}
        />
      ));

      const button = screen.getByRole('button');
      expect(document.activeElement).not.toBe(button);

      expect(handleFocus).toHaveBeenCalledTimes(0);
      await user.keyboard('[Tab]');
      expect(button).toHaveFocus();
      expect(handleFocus).toHaveBeenCalledTimes(1);

      await user.keyboard('[Enter]');
      expect(handleKeyDown).toHaveBeenCalledTimes(0);
      expect(handleClick).toHaveBeenCalledTimes(0);

      await user.keyboard('[Space]');
      expect(handleKeyUp).toHaveBeenCalledTimes(0);
      expect(handleClick).toHaveBeenCalledTimes(0);

      await user.click(button);
      expect(handleKeyDown).toHaveBeenCalledTimes(0);
      expect(handleKeyUp).toHaveBeenCalledTimes(0);
      expect(handleClick).toHaveBeenCalledTimes(0);

      expect(handleBlur).toHaveBeenCalledTimes(0);
      await user.keyboard('[Tab]');
      expect(handleBlur).toHaveBeenCalledTimes(1);
      expect(document.activeElement).not.toBe(button);
    });
  });

  describe('param: disabled', () => {
    function TestButton(props: TestProps) {
      const { getButtonProps } = useButton({
        disabled: true,
        focusableWhenDisabled: true,
        native: false,
      });

      return <span {...getButtonProps(props)} />;
    }

    const fireKeyDown = (element: HTMLElement) => {
      element.focus();
      flush();
      return fireEvent.keyDown(element, { key: 'a' });
    };

    it.each([
      { name: 'click', fire: (element: HTMLElement) => fireEvent.click(element) },
      { name: 'pointerdown', fire: (element: HTMLElement) => fireEvent.pointerDown(element) },
      { name: 'keydown', fire: fireKeyDown },
    ])('prevents the default action of a $name on the button', async ({ fire }) => {
      render(() => (
        <TestButton>
          <span tabindex={-1}>Nested</span>
        </TestButton>
      ));

      expect(fire(screen.getByRole('button'))).toBe(false);
      expect(fire(screen.getByText('Nested'))).toBe(false);
    });

    it.each([
      { name: 'click', fire: (element: HTMLElement) => fireEvent.click(element) },
      { name: 'pointerdown', fire: (element: HTMLElement) => fireEvent.pointerDown(element) },
      { name: 'keydown', fire: fireKeyDown },
    ])(
      'allows the default action of a $name on an element portaled out of the button, without calling the handler',
      async ({ name, fire }) => {
        const handleEvent = vi.fn();
        render(() => (
          <TestButton onClick={handleEvent} onPointerDown={handleEvent} onKeyDown={handleEvent}>
            <Portal mount={document.body}>
              <input type="checkbox" aria-label={name} />
            </Portal>
          </TestButton>
        ));

        const notPrevented = fire(screen.getByRole('checkbox', { name }));

        expect(notPrevented).toBe(true);
        expect(handleEvent).toHaveBeenCalledTimes(0);
      },
    );
  });

  describe('param: tabIndex', () => {
    it('returns tabIndex in getButtonProps when host component is BUTTON', async () => {
      function TestButton() {
        const { getButtonProps } = useButton();

        // Solid: read untracked, as the component body is not a tracking scope.
        expect(untrack(() => (getButtonProps() as { tabindex?: number }).tabindex)).toBe(0);

        return <button {...getButtonProps()} />;
      }

      render(() => <TestButton />);
      expect(screen.getByRole('button')).toHaveProperty('tabIndex', 0);
    });

    it('returns tabIndex in getButtonProps when host component is not BUTTON', async () => {
      function TestButton() {
        const ref = { current: null };
        const { getButtonProps, buttonRef } = useButton({ native: false });
        useMergedRefs(ref, buttonRef as any);

        // Solid: read untracked, as the component body is not a tracking scope.
        expect(untrack(() => (getButtonProps() as { tabindex?: number }).tabindex)).toBe(0);

        return <span {...getButtonProps()} />;
      }

      render(() => <TestButton />);
      expect(screen.getByRole('button')).toHaveProperty('tabIndex', 0);
    });

    it('returns tabIndex in getButtonProps if it is explicitly provided', async () => {
      const customTabIndex = 3;
      function TestButton() {
        const { getButtonProps } = useButton({ tabIndex: customTabIndex });
        return <button {...getButtonProps()} />;
      }

      render(() => <TestButton />);
      expect(screen.getByRole('button')).toHaveProperty('tabIndex', customTabIndex);
    });
  });

  describe('arbitrary props', () => {
    it('are passed to the host component', async () => {
      const buttonTestId = 'button-test-id';
      function TestButton() {
        const { getButtonProps } = useButton();
        return <button {...getButtonProps({ 'data-testid': buttonTestId })} />;
      }

      render(() => <TestButton />);
      expect(screen.getByRole('button')).toHaveAttribute('data-testid', buttonTestId);
    });
  });

  describe('event handlers', () => {
    it('key: Space fires keyup then click on non-composite buttons', async () => {
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false });

        return <span {...getButtonProps(props)} />;
      }

      render(() => (
        <TestButton onKeyDown={handleKeyDown} onKeyUp={handleKeyUp} onClick={handleClick} />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(0);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('key: Space fires keydown then click on composite buttons', async () => {
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: true });

        return <span {...getButtonProps(props)} />;
      }

      render(() => (
        <TestButton
          tabIndex={0}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onClick={handleClick}
        />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('key: Space fires keydown then click on composite links', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: true });

        return <a href="#test" {...getButtonProps(props)} />;
      }

      render(() => <TestButton onClick={handleClick} />);

      const link = screen.getByRole('button');

      await focusElement(link);
      expect(link).toHaveFocus();

      fireEvent.keyDown(link, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(link, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('does not click composite links when Space is prevented for text navigation', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: true });

        return <a href="#test" {...getButtonProps({ role: 'menuitem', ...props })} />;
      }

      render(() => (
        <TestButton onKeyDown={(event: Event) => event.preventDefault()} onClick={handleClick} />
      ));

      const link = screen.getByRole('menuitem');

      await focusElement(link);
      expect(link).toHaveFocus();

      fireEvent.keyDown(link, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(0);
    });

    it('does not click composite gridcells when Space is prevented', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: true });

        return <div {...getButtonProps({ role: 'gridcell', tabIndex: 0, ...props })} />;
      }

      render(() => (
        <TestButton onKeyDown={(event: Event) => event.preventDefault()} onClick={handleClick} />
      ));

      const gridcell = screen.getByRole('gridcell');

      await focusElement(gridcell);
      expect(gridcell).toHaveFocus();

      fireEvent.keyDown(gridcell, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(0);
    });

    it('clicks composite switches when Space is prevented', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: true });

        return <div {...getButtonProps({ role: 'switch', tabIndex: 0, ...props })} />;
      }

      render(() => (
        <TestButton onKeyDown={(event: Event) => event.preventDefault()} onClick={handleClick} />
      ));

      const switchElement = screen.getByRole('switch');

      await focusElement(switchElement);
      expect(switchElement).toHaveFocus();

      fireEvent.keyDown(switchElement, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('key: Space fires keydown then click on native composite buttons', async () => {
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ composite: true });

        return <button {...getButtonProps(props)} />;
      }

      render(() => (
        <TestButton onKeyDown={handleKeyDown} onKeyUp={handleKeyUp} onClick={handleClick} />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('does not fire duplicate clicks for Space on native composite buttons', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ composite: true });

        return <button {...getButtonProps(props)} />;
      }

      const user = userEvent.setup();
      render(() => <TestButton onClick={handleClick} />);

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      await user.keyboard('[Space]');
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('fires a single click for nested non-native composite buttons', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const outer = useButton({ native: false, composite: true });
        const inner = useButton({ native: false, composite: true });

        return <span {...outer.getButtonProps(inner.getButtonProps(props))} />;
      }

      const user = userEvent.setup();
      render(() => <TestButton tabIndex={0} onClick={handleClick} />);

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      await user.keyboard('[Space]');
      expect(handleClick).toHaveBeenCalledTimes(1);

      await user.keyboard('[Enter]');
      expect(handleClick).toHaveBeenCalledTimes(2);
    });

    it('key: Space preserves native submit semantics on composite buttons', async () => {
      const handleSubmit = vi.fn((event: SubmitEvent) => {
        event.preventDefault();
      });

      function TestButton() {
        const { getButtonProps } = useButton({ composite: true });

        return (
          <form onSubmit={handleSubmit}>
            <button {...getButtonProps({ type: 'submit' })}>Submit</button>
          </form>
        );
      }

      render(() => <TestButton />);

      const button = screen.getByRole('button', { name: 'Submit' });

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleSubmit).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleSubmit).toHaveBeenCalledTimes(1);
    });

    it('key: Space preserves native reset semantics on composite buttons', async () => {
      const handleReset = vi.fn((event: Event) => {
        event.preventDefault();
      });

      function TestButton() {
        const { getButtonProps } = useButton({ composite: true });

        return (
          <form onReset={handleReset}>
            <button {...getButtonProps({ type: 'reset' })}>Reset</button>
          </form>
        );
      }

      render(() => <TestButton />);

      const button = screen.getByRole('button', { name: 'Reset' });

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleReset).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleReset).toHaveBeenCalledTimes(1);
    });

    it('does not click composite buttons when keydown calls preventBaseUIHandler', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: true });

        return <span {...getButtonProps(props)} />;
      }

      render(() => (
        <TestButton
          tabIndex={0}
          onKeyDown={(event: Event) =>
            (
              event as unknown as KeyboardEvent & {
                preventBaseUIHandler: () => void;
              }
            ).preventBaseUIHandler()
          }
          onClick={handleClick}
        />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(0);
    });

    it('does not click non-composite buttons when keydown/keyup calls preventBaseUIHandler', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false });

        return <span {...getButtonProps(props)} />;
      }

      const preventBaseUIHandler = (event: Event) =>
        (event as Event & { preventBaseUIHandler: () => void }).preventBaseUIHandler();

      render(() => (
        <TestButton
          tabIndex={0}
          onKeyDown={preventBaseUIHandler}
          onKeyUp={preventBaseUIHandler}
          onClick={handleClick}
        />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      // Enter activates on keydown; the consumer prevents it.
      fireEvent.keyDown(button, { key: 'Enter' });
      expect(handleClick).toHaveBeenCalledTimes(0);

      // Space activates on keyup; the consumer prevents it.
      fireEvent.keyDown(button, { key: ' ' });
      fireEvent.keyUp(button, { key: ' ' });
      expect(handleClick).toHaveBeenCalledTimes(0);
    });

    it('key: Enter does not click non-native buttons when keydown calls preventDefault', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false });

        return <span {...getButtonProps(props)} />;
      }

      const user = userEvent.setup();
      render(() => (
        <TestButton
          tabIndex={0}
          onKeyDown={(event: Event) => event.preventDefault()}
          onClick={handleClick}
        />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      // Match native buttons: preventing the keydown's default cancels Enter activation.
      await user.keyboard('[Enter]');
      expect(handleClick).toHaveBeenCalledTimes(0);
    });

    it('key: Space does not click non-native buttons when keyup calls preventDefault', async () => {
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false });

        return <span {...getButtonProps(props)} />;
      }

      const user = userEvent.setup();
      render(() => (
        <TestButton
          tabIndex={0}
          onKeyUp={(event: Event) => event.preventDefault()}
          onClick={handleClick}
        />
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      // Match native buttons: preventing the keyup's default cancels Space activation.
      await user.keyboard('[Space]');
      expect(handleClick).toHaveBeenCalledTimes(0);
    });

    it('key: Space fires keydown then click when in composite root context', async () => {
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false });

        return <span {...getButtonProps(props)} />;
      }

      render(() => (
        <CompositeRoot>
          <TestButton
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onKeyUp={handleKeyUp}
            onClick={handleClick}
          />
        </CompositeRoot>
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('key: Space fires keydown then click on native buttons in composite root context', async () => {
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton();

        return <button {...getButtonProps(props)} />;
      }

      render(() => (
        <CompositeRoot>
          <TestButton onKeyDown={handleKeyDown} onKeyUp={handleKeyUp} onClick={handleClick} />
        </CompositeRoot>
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('`composite=false` keeps keyup activation inside composite root context', async () => {
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false, composite: false });

        return <span {...getButtonProps(props)} />;
      }

      render(() => (
        <CompositeRoot>
          <TestButton onKeyDown={handleKeyDown} onKeyUp={handleKeyUp} onClick={handleClick} />
        </CompositeRoot>
      ));

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      fireEvent.keyDown(button, { key: ' ' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(0);

      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it('key: Enter fires keydown then click on non-native buttons', async () => {
      const handleKeyDown = vi.fn();
      const handleClick = vi.fn();

      function TestButton(props: TestProps) {
        const { getButtonProps } = useButton({ native: false });

        return <span {...getButtonProps(props)} />;
      }

      render(() => <TestButton onKeyDown={handleKeyDown} onClick={handleClick} />);

      const button = screen.getByRole('button');

      await focusElement(button);
      expect(button).toHaveFocus();

      expect(handleKeyDown).toHaveBeenCalledTimes(0);
      fireEvent.keyDown(button, { key: 'Enter' });
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(handleClick).toHaveBeenCalledTimes(1);
    });
  });

  describe.skipIf(isJSDOM)('server-side rendering', () => {
    it('should server-side render', async () => {
      const { container } = await renderToString(NonNativeTestButton, { disabled: true });

      expect(container.firstChild).toHaveProperty('role', 'button');
    });

    it('adds disabled attribute', async () => {
      await renderToString(NativeTestButton, { disabled: true, children: 'Submit' });
      expect(screen.getByRole('button')).toHaveProperty('disabled');
    });
  });

  describe('dev warnings', () => {
    it('errors if nativeButton=true but ref is not a button', async () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});
      function TestButton() {
        const { getButtonProps, buttonRef } = useButton({ native: true });
        return <span {...getButtonProps()} ref={buttonRef} />;
      }
      render(() => <TestButton />);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Base UI: A component that acts as a button expected a native <button> because ' +
            'the `nativeButton` prop is true. Rendering a non-<button> removes native button semantics, ' +
            'which can impact forms and accessibility. Use a real <button> in the `render` prop, or set ' +
            '`nativeButton` to `false`.',
        ),
      );
    });

    it('errors if nativeButton=false but ref is a button', async () => {
      const errorSpy = vi
        .spyOn(console, 'error')
        .mockName('console.error')
        .mockImplementation(() => {});
      function TestButton() {
        const { getButtonProps, buttonRef } = useButton({ native: false });
        return <button {...getButtonProps()} ref={buttonRef} />;
      }
      render(() => <TestButton />);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Base UI: A component that acts as a button expected a non-<button> because ' +
            'the `nativeButton` prop is false. Rendering a <button> keeps native behavior while Base UI ' +
            'applies non-native attributes and handlers, which can add unintended extra attributes ' +
            '(such as `role` or `aria-disabled`). Use a non-<button> in the `render` prop, or set ' +
            '`nativeButton` to `true`.',
        ),
      );
    });
  });
});
