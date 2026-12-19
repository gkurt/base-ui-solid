// Port of packages/react/src/menu/input/MenuInput.tsx
//
// Solid: a plain function component; `ref` stays in the props. The navigation props, whose key
// set follows the store, are a live props object. Solid never calls refs with `null`, so the
// input reports losing focus when it unmounts.
import { onCleanup, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { ownerDocument } from '../../base-utils/owner';
import { activeElement } from '../../base-utils/shadowDom';
import { createLiveProps } from '../../base-utils/createLiveProps';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { FilterDropdownInput } from '../../filter-dropdown/input/FilterDropdownInput';
import type {
  FilterDropdownInputProps,
  FilterDropdownInputState,
} from '../../filter-dropdown/input/FilterDropdownInput';
import { useFilterDropdownValueContext } from '../../filter-dropdown/root/FilterDropdownRootContext';
import { mergeProps } from '../../merge-props';
import type { HTMLProps } from '../../internals/types';
import { useMenuFilterKeyDown } from '../filter-root/useMenuFilterKeyDown';
import { useMenuFilterPart } from '../filter-root/MenuFilterContext';
import { useMenuRootContext } from '../root/MenuRootContext';

type Ref<T> = ((instance: T) => void) | { current: T | null } | null | undefined;

/**
 * A search field that filters the menu items.
 * Requires the menu to be wrapped in `Menu.FilterProvider`.
 * Renders an `<input>` element.
 *
 * Documentation: [Base UI Menu](https://base-ui.com/react/components/menu)
 */
export function MenuInput(componentProps: MenuInput.Props): JSX.Element {
  useMenuFilterPart('Input');
  const { store } = useMenuRootContext();
  const value = useFilterDropdownValueContext();

  const inputProps = store.useState('inputProps');
  const navigationProps = createLiveProps(() => {
    const { onKeyDown, ...rest } = inputProps() as HTMLProps;
    return rest;
  });
  const activeItemId = store.useState('highlightedItemId');

  const handleKeyDown = useMenuFilterKeyDown(() => value() !== '');
  const handleInputRef = (input: HTMLInputElement) => {
    // Ref changes cover input removal without blur.
    store.set('inputFocused', activeElement(ownerDocument(input)) === input);
  };
  onCleanup(() => {
    store.set('inputFocused', false);
  });

  const mergedRefs = useMergedRefs<HTMLInputElement>(
    untrack(() => (componentProps as { ref?: Ref<HTMLInputElement> }).ref),
    handleInputRef,
  );
  const mergedProps = mergeProps<FilterDropdownInputProps>(
    {
      onKeyDown: handleKeyDown,
      onFocus() {
        store.set('inputFocused', true);
      },
      onBlur() {
        store.set('inputFocused', false);
      },
    },
    componentProps,
  );

  // Solid: the compiler drops a component `ref` written as a logical expression
  // (`ref={mergedRefs ?? undefined}`), so `handleInputRef` never ran. Upstream passes the merged
  // ref directly; it is resolved into a plain binding first here.
  const inputRef = mergedRefs ?? undefined;

  return (
    <FilterDropdownInput
      {...mergedProps}
      activeItemId={activeItemId()}
      navigationProps={navigationProps}
      ref={inputRef}
    />
  );
}

export interface MenuInputState extends FilterDropdownInputState {}
export interface MenuInputProps extends FilterDropdownInputProps {}

export namespace MenuInput {
  export type State = MenuInputState;
  export type Props = MenuInputProps;
}
