// Solid-only: server-rendered components for useButton.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useButton } from './useButton';

type Props = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, 'disabled'> & {
  disabled?: boolean;
};

export function NonNativeTestButton(props: Props) {
  const otherProps = omit(props, 'disabled');
  const { getButtonProps } = useButton({
    get disabled() {
      return props.disabled;
    },
    native: false,
  });

  return <span {...(getButtonProps(otherProps as any) as any)} />;
}

export function NativeTestButton(props: Props) {
  const otherProps = omit(props, 'disabled');
  const { getButtonProps } = useButton({
    get disabled() {
      return props.disabled;
    },
  });
  return <button {...(getButtonProps(otherProps as any) as any)} />;
}
