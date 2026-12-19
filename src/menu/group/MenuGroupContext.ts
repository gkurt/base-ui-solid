// Port of packages/react/src/menu/group/MenuGroupContext.ts
//
// Solid: the context defaults to `null` (see PORTING.md); `React.Dispatch<SetStateAction>` becomes
// a setter that also takes an updater.
import { createContext, useContext } from 'solid-js';

export type MenuGroupContext = (
  value: string | undefined | ((prev: string | undefined) => string | undefined),
) => void;

export const MenuGroupContext = createContext<MenuGroupContext | null>(null);

export function useMenuGroupRootContext() {
  const context = useContext(MenuGroupContext);
  if (context === null) {
    throw new Error(
      'MenuGroupContext is missing. Menu group parts must be used within <Menu.Group> or <Menu.RadioGroup>.',
    );
  }

  return context;
}
