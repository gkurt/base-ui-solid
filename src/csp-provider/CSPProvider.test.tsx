// Port of packages/react/src/csp-provider/CSPProvider.test.tsx
import { expect, describe, it } from 'vitest';
import { render } from 'test-utils';
import { ScrollArea } from '../scroll-area';
import { Select } from '../select';
import { PasswordFieldPreview as PasswordField } from '../password-field';
import { CSPProvider } from '.';

function queryDisableScrollbarStyle() {
  const styles = Array.from(document.querySelectorAll('style'));
  return (
    styles.find((element) => element.textContent?.includes('.base-ui-disable-scrollbar')) ?? null
  );
}

function queryHideNativeRevealStyle() {
  const styles = Array.from(document.querySelectorAll('style'));
  return (
    styles.find((element) => element.textContent?.includes('.base-ui-hide-native-reveal')) ?? null
  );
}

describe('<CSPProvider />', () => {
  it('does not render inline style tags when disableStyleElements is true', () => {
    render(() => (
      <CSPProvider disableStyleElements>
        <ScrollArea.Root>
          <ScrollArea.Viewport />
        </ScrollArea.Root>
      </CSPProvider>
    ));

    expect(queryDisableScrollbarStyle()).toBeNull();
  });

  it('does not render Select inline style tags when disableStyleElements is true', () => {
    render(() => (
      <CSPProvider disableStyleElements>
        <Select.Root defaultOpen>
          <Select.Trigger>
            <Select.Value />
          </Select.Trigger>
          <Select.Portal>
            <Select.Positioner>
              <Select.Popup>
                <Select.Item value="a">a</Select.Item>
              </Select.Popup>
            </Select.Positioner>
          </Select.Portal>
        </Select.Root>
      </CSPProvider>
    ));

    expect(queryDisableScrollbarStyle()).toBeNull();
  });

  it('does not render PasswordField inline style tags when disableStyleElements is true', () => {
    render(() => (
      <CSPProvider disableStyleElements>
        <PasswordField.Root>
          <PasswordField.Input />
        </PasswordField.Root>
      </CSPProvider>
    ));

    expect(document.querySelector('input')).toHaveClass('base-ui-hide-native-reveal');
    expect(queryHideNativeRevealStyle()).toBeNull();
  });

  it('applies nonce to inline style tags', () => {
    render(() => (
      <CSPProvider nonce="test-nonce">
        <ScrollArea.Root>
          <ScrollArea.Viewport />
        </ScrollArea.Root>
      </CSPProvider>
    ));

    const style = queryDisableScrollbarStyle();
    expect(style).not.toBeNull();
    expect(style).toHaveAttribute('nonce', 'test-nonce');
  });

  it('applies nonce to the PasswordField inline style tag', () => {
    render(() => (
      <CSPProvider nonce="test-nonce">
        <PasswordField.Root>
          <PasswordField.Input />
        </PasswordField.Root>
      </CSPProvider>
    ));

    const style = queryHideNativeRevealStyle();
    expect(style).not.toBeNull();
    expect(style).toHaveAttribute('nonce', 'test-nonce');
  });

  it('renders inline style tags by default', () => {
    render(() => (
      <ScrollArea.Root>
        <ScrollArea.Viewport />
      </ScrollArea.Root>
    ));

    const style = queryDisableScrollbarStyle();
    expect(style).not.toBeNull();
  });
});
