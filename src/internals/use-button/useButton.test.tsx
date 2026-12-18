// Port of packages/react/src/internals/use-button/useButton.test.tsx (rewritten for Solid rendering).
// Covers the upstream behaviours that do not need CompositeRoot (ported separately) or a browser.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { render, screen, fireEvent, flush } from 'test-utils';
import { useButton, type UseButtonParameters } from './useButton';

function TestButton(props: {
  params?: UseButtonParameters;
  tag?: 'button' | 'span';
  [key: string]: any;
}) {
  const { getButtonProps, buttonRef } = useButton(props.params);
  const { params: _params, tag: _tag, ...external } = props;
  const buttonProps = getButtonProps(external);
  return props.tag === 'span' ? (
    <span ref={buttonRef} {...buttonProps} />
  ) : (
    <button ref={buttonRef} {...buttonProps} />
  );
}

describe('useButton', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('non-native button', () => {
    describe('keyboard interactions', () => {
      it.each([
        { key: 'Enter', event: 'keyDown' as const },
        { key: ' ', event: 'keyUp' as const },
      ])('can be activated with "$key" key', ({ key, event }) => {
        const clickSpy = vi.fn();
        render(() => <TestButton tag="span" params={{ native: false }} onClick={clickSpy} />);

        const button = screen.getByRole('button');
        button.focus();
        expect(button).toHaveFocus();

        fireEvent.keyDown(button, { key });
        if (event === 'keyUp') {
          expect(clickSpy).toHaveBeenCalledTimes(0);
        }
        fireEvent.keyUp(button, { key });
        expect(clickSpy).toHaveBeenCalledTimes(1);
      });

      it('does not set a type prop', () => {
        let buttonProps: Record<string, unknown> | undefined;
        function Button() {
          const { getButtonProps } = useButton({ native: false });
          buttonProps = getButtonProps();
          return <span {...buttonProps} />;
        }

        render(() => <Button />);
        // `toHaveProperty` reads `getOwnPropertyDescriptor`, which the mergeProps proxy answers
        // for any key; `in` checks the merged key set.
        expect('type' in buttonProps!).toBe(false);
        expect(screen.getByRole('button')).not.toHaveAttribute('type');
        expect(screen.getByRole('button')).toHaveAttribute('role', 'button');
      });
    });
  });

  describe('native button', () => {
    it('sets type="button" and no role', () => {
      render(() => <TestButton />);
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('type', 'button');
      expect(button).not.toHaveAttribute('role');
    });

    it('does not dispatch its own click on Enter or Space', () => {
      const clickSpy = vi.fn();
      render(() => <TestButton onClick={clickSpy} />);
      const button = screen.getByRole('button');

      fireEvent.keyDown(button, { key: 'Enter' });
      fireEvent.keyUp(button, { key: 'Enter' });
      fireEvent.keyDown(button, { key: ' ' });
      fireEvent.keyUp(button, { key: ' ' });
      expect(clickSpy).toHaveBeenCalledTimes(0);
    });
  });

  describe('param: focusableWhenDisabled', () => {
    it('allows disabled buttons to be focused', () => {
      render(() => <TestButton params={{ disabled: true, focusableWhenDisabled: true }} />);
      const button = screen.getByRole('button');
      expect(button).not.toHaveAttribute('disabled');
      expect(button).toHaveAttribute('aria-disabled', 'true');
      button.focus();
      expect(button).toHaveFocus();
    });

    it('prevents interactions except focus and blur', () => {
      const handleClick = vi.fn();
      const handleKeyDown = vi.fn();
      const handleKeyUp = vi.fn();
      const handleFocus = vi.fn();
      const handleBlur = vi.fn();

      render(() => (
        <TestButton
          tag="span"
          params={{ disabled: true, focusableWhenDisabled: true, native: false }}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onFocus={handleFocus}
          onBlur={handleBlur}
        />
      ));

      const button = screen.getByRole('button');
      button.focus();
      expect(button).toHaveFocus();
      expect(handleFocus).toHaveBeenCalledTimes(1);

      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(false);
      expect(handleKeyDown).toHaveBeenCalledTimes(0);
      expect(handleClick).toHaveBeenCalledTimes(0);

      fireEvent.keyDown(button, { key: ' ' });
      fireEvent.keyUp(button, { key: ' ' });
      expect(handleKeyUp).toHaveBeenCalledTimes(0);
      expect(handleClick).toHaveBeenCalledTimes(0);

      expect(fireEvent.click(button)).toBe(false);
      expect(handleClick).toHaveBeenCalledTimes(0);

      button.blur();
      expect(handleBlur).toHaveBeenCalledTimes(1);
    });
  });

  describe('param: disabled', () => {
    it('adds the disabled attribute to a native button', () => {
      const clickSpy = vi.fn();
      render(() => <TestButton params={{ disabled: true }} onClick={clickSpy} />);
      const button = screen.getByRole('button');
      expect(button).toHaveProperty('disabled', true);
      expect(button).not.toHaveAttribute('aria-disabled');
    });

    it('marks a non-native button aria-disabled and removes it from the tab order', () => {
      const clickSpy = vi.fn();
      render(() => (
        <TestButton tag="span" params={{ disabled: true, native: false }} onClick={clickSpy} />
      ));
      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveProperty('tabIndex', -1);

      fireEvent.click(button);
      fireEvent.keyDown(button, { key: 'Enter' });
      fireEvent.keyUp(button, { key: ' ' });
      expect(clickSpy).toHaveBeenCalledTimes(0);
    });

    it.each([
      { name: 'click', fire: (el: HTMLElement) => fireEvent.click(el) },
      { name: 'pointerdown', fire: (el: HTMLElement) => fireEvent.pointerDown(el) },
      {
        name: 'keydown',
        fire: (el: HTMLElement) => {
          el.focus();
          return fireEvent.keyDown(el, { key: 'a' });
        },
      },
    ])('prevents the default action of a $name on the button', ({ fire }) => {
      render(() => (
        <TestButton tag="span" params={{ disabled: true, focusableWhenDisabled: true, native: false }}>
          <span tabindex={-1}>Nested</span>
        </TestButton>
      ));

      expect(fire(screen.getByRole('button'))).toBe(false);
      expect(fire(screen.getByText('Nested'))).toBe(false);
    });

    it('follows a changing disabled param', () => {
      const clickSpy = vi.fn();
      const [disabled, setDisabled] = createSignal(true);
      render(() => (
        <TestButton
          tag="span"
          params={{
            native: false,
            get disabled() {
              return disabled();
            },
          }}
          onClick={clickSpy}
        />
      ));
      const button = screen.getByRole('button');
      fireEvent.keyDown(button, { key: 'Enter' });
      expect(clickSpy).toHaveBeenCalledTimes(0);
      expect(button).toHaveAttribute('aria-disabled', 'true');

      setDisabled(false);
      flush();
      expect(button).not.toHaveAttribute('aria-disabled');
      expect(button).toHaveProperty('tabIndex', 0);
      fireEvent.keyDown(button, { key: 'Enter' });
      expect(clickSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('param: tabIndex', () => {
    it('sets tabIndex 0 on a native button', () => {
      render(() => <TestButton />);
      expect(screen.getByRole('button')).toHaveProperty('tabIndex', 0);
    });

    it('sets tabIndex 0 on a non-native button', () => {
      render(() => <TestButton tag="span" params={{ native: false }} />);
      expect(screen.getByRole('button')).toHaveProperty('tabIndex', 0);
    });

    it('uses an explicitly provided tabIndex', () => {
      render(() => <TestButton params={{ tabIndex: 3 }} />);
      expect(screen.getByRole('button')).toHaveProperty('tabIndex', 3);
    });
  });

  describe('arbitrary props', () => {
    it('are passed to the host component', () => {
      render(() => <TestButton data-testid="button-test-id" />);
      expect(screen.getByRole('button')).toHaveAttribute('data-testid', 'button-test-id');
    });
  });

  describe('event handlers', () => {
    it('key: Space fires keyup then click on non-composite buttons', () => {
      const calls: string[] = [];
      render(() => (
        <TestButton
          tag="span"
          params={{ native: false }}
          onKeyDown={() => calls.push('keydown')}
          onKeyUp={() => calls.push('keyup')}
          onClick={() => calls.push('click')}
        />
      ));
      const button = screen.getByRole('button');
      fireEvent.keyDown(button, { key: ' ' });
      expect(calls).toEqual(['keydown']);
      fireEvent.keyUp(button, { key: ' ' });
      expect(calls).toEqual(['keydown', 'keyup', 'click']);
    });

    it('key: Space fires keydown then click on composite buttons', () => {
      const calls: string[] = [];
      render(() => (
        <TestButton
          tag="span"
          params={{ native: false, composite: true }}
          onKeyDown={() => calls.push('keydown')}
          onKeyUp={() => calls.push('keyup')}
          onClick={() => calls.push('click')}
        />
      ));
      const button = screen.getByRole('button');
      fireEvent.keyDown(button, { key: ' ' });
      expect(calls).toEqual(['keydown', 'click']);
      fireEvent.keyUp(button, { key: ' ' });
      expect(calls).toEqual(['keydown', 'click', 'keyup']);
    });

    it('key: Enter fires keydown then click on non-native buttons', () => {
      const calls: string[] = [];
      render(() => (
        <TestButton
          tag="span"
          params={{ native: false }}
          onKeyDown={() => calls.push('keydown')}
          onClick={() => calls.push('click')}
        />
      ));
      fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });
      expect(calls).toEqual(['keydown', 'click']);
    });

    it('does not click non-composite buttons when keydown/keyup calls preventBaseUIHandler', () => {
      const clickSpy = vi.fn();
      render(() => (
        <TestButton
          tag="span"
          params={{ native: false }}
          onKeyDown={(event: any) => event.preventBaseUIHandler()}
          onKeyUp={(event: any) => event.preventBaseUIHandler()}
          onClick={clickSpy}
        />
      ));
      const button = screen.getByRole('button');
      fireEvent.keyDown(button, { key: 'Enter' });
      fireEvent.keyUp(button, { key: ' ' });
      expect(clickSpy).toHaveBeenCalledTimes(0);
    });

    it('key: Enter does not click non-native buttons when keydown calls preventDefault', () => {
      const clickSpy = vi.fn();
      render(() => (
        <TestButton
          tag="span"
          params={{ native: false }}
          onKeyDown={(event: KeyboardEvent) => event.preventDefault()}
          onClick={clickSpy}
        />
      ));
      fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });
      expect(clickSpy).toHaveBeenCalledTimes(0);
    });

    it('key: Space does not click non-native buttons when keyup calls preventDefault', () => {
      const clickSpy = vi.fn();
      render(() => (
        <TestButton
          tag="span"
          params={{ native: false }}
          onKeyUp={(event: KeyboardEvent) => event.preventDefault()}
          onClick={clickSpy}
        />
      ));
      fireEvent.keyUp(screen.getByRole('button'), { key: ' ' });
      expect(clickSpy).toHaveBeenCalledTimes(0);
    });
  });

  describe('dev warnings', () => {
    it('errors if nativeButton=true but ref is not a button', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(() => <TestButton tag="span" params={{ native: true }} />);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Base UI: A component that acts as a button expected a native <button> because ' +
            'the `nativeButton` prop is true.',
        ),
      );
    });

    it('errors if nativeButton=false but ref is a button', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(() => <TestButton params={{ native: false }} />);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Base UI: A component that acts as a button expected a non-<button> because ' +
            'the `nativeButton` prop is false.',
        ),
      );
    });
  });
});
