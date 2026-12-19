// Port of packages/react/src/menu/filter-root/useMenuFilterRoot.ts
// Solid: the props are split with `omit`, and the split halves read the props lazily (getters).
import { merge, omit } from 'solid-js';
import type { MenuFilterRootProps } from './MenuFilterRoot';
import type { MenuFilterDropdownProps } from './MenuFilterDropdown';

/** Splits a filterable root's props between the menu root and the filter below it. */
export function useMenuFilterRoot<Payload>(props: MenuFilterRootProps<Payload>) {
  const otherProps = omit(
    props,
    'children',
    'value',
    'defaultValue',
    'onValueChange',
    'filter',
    'autoHighlight',
    'locale',
  );
  const autoHighlight = () => props.autoHighlight ?? false;

  const virtualFocusRef = { current: null as HTMLElement | null };

  const dropdownProps: Omit<MenuFilterDropdownProps, 'children'> = {
    get value() {
      return props.value;
    },
    get defaultValue() {
      return props.defaultValue;
    },
    get onValueChange() {
      return props.onValueChange;
    },
    get filter() {
      return props.filter;
    },
    get autoHighlight() {
      return autoHighlight();
    },
    get locale() {
      return props.locale;
    },
  };

  return {
    get children() {
      return props.children;
    },
    rootProps: merge(otherProps, {
      virtualFocus: true,
      virtualFocusRef,
      get allowEscape() {
        return !autoHighlight();
      },
      get resetOnPointerLeave() {
        return autoHighlight() !== 'always';
      },
    }),
    dropdownProps,
  };
}
