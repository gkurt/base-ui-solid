// Port of packages/react/test/floating-ui-tests/Button.tsx
// Solid: `forwardRef` is the `ref` prop, forwarded by the spread; `clsx` joins the classes.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import styles from './Button.module.css';

/** @internal */
export function Button(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>) {
  const other = omit(props, 'class');
  return (
    // eslint-disable-next-line react/button-has-type
    <button {...other} class={[props.class, styles.Button].filter(Boolean).join(' ')} />
  );
}
