// Port of packages/react/src/password-field/toggle/PasswordFieldToggleContext.ts
// Solid: `createContext<T | null>(null)` (read with `?? undefined`), and the value is an accessor
// because the toggle's `disabled` changes over time.
import { createContext, type Accessor } from 'solid-js';

/**
 * Whether the toggle should ignore user interaction.
 */
export const PasswordFieldToggleContext = createContext<Accessor<boolean> | null>(null);
