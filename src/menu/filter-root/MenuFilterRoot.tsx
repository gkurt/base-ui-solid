// Port of packages/react/src/menu/filter-root/MenuFilterRoot.tsx
// Solid: the children are read through a getter inside the payload render function.
import type { JSX } from '@solidjs/web';
import { MenuRootInternal } from '../root/MenuRoot';
import type { MenuRoot } from '../root/MenuRoot';
import type { MenuFilterProviderOptions } from '../filter-provider/MenuFilterProviderOptions';
import type { PayloadChildRenderFunction } from '../../utils/popups/popupRoot';
import { MenuFilterDropdown } from './MenuFilterDropdown';
import { useMenuFilterRoot } from './useMenuFilterRoot';

/**
 * The filterable implementation of `Menu.Root`, rendered in its place when the root sits inside
 * `Menu.FilterProvider`. Reached through the provider only, so a plain menu never bundles it.
 *
 * @internal
 */
export function MenuFilterRoot<Payload>(props: MenuFilterRootProps<Payload>): JSX.Element {
  const root = useMenuFilterRoot(props);

  return (
    <MenuRootInternal {...root.rootProps}>
      {(payload: { payload: Payload | undefined }) => (
        <MenuFilterDropdown {...root.dropdownProps}>
          {(() => {
            const children = root.children;
            return typeof children === 'function' && children.length > 0
              ? (children as PayloadChildRenderFunction<Payload>)(payload)
              : (children as JSX.Element);
          })()}
        </MenuFilterDropdown>
      )}
    </MenuRootInternal>
  );
}

export type MenuFilterRootProps<Payload = unknown> = MenuRoot.Props<Payload> &
  MenuFilterProviderOptions;
