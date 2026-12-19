// Port of packages/react/src/select/filter-root/SelectFilterItem.tsx
// Solid: a plain function component; `ref` stays in the props and is merged (read once, as
// upstream's forwarded ref) with the filter's. The option renders in a `<Show>` over `visible`.
import { Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { useFilterDropdownItem } from '../../filter-dropdown/item/useFilterDropdownItem';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { mergeProps } from '../../merge-props';
import { SelectItemPlain } from '../item/SelectItem';
import type { SelectItemProps } from '../item/SelectItem';

type Ref<T> = ((instance: T) => void) | { current: T | null } | null | undefined;

function preventDefault(event: MouseEvent) {
  event.preventDefault();
}

/**
 * An option of a filterable select. The input holds real focus, so the option is never in the tab
 * order, a press on it must not move focus, and it needs an id for the input's
 * `aria-activedescendant`.
 */
export function SelectFilterItem(props: SelectItemProps): JSX.Element {
  const { visible, ref: filterRef } = useFilterDropdownItem({
    get label() {
      return props.label;
    },
    get children() {
      return props.children;
    },
    get render() {
      return props.render;
    },
  });
  const id = useBaseUiId();
  const ref = useMergedRefs<HTMLElement>(
    untrack(() => (props as { ref?: Ref<HTMLElement> }).ref),
    filterRef,
  );

  const itemProps = mergeProps<SelectItemProps>(
    {
      get id() {
        return id();
      },
      tabindex: -1,
      onMouseDown: preventDefault,
    },
    props,
    // Solid: the merged ref goes in the last layer, so the consumer's own `ref` doesn't replace it.
    { ref: ref ?? undefined },
  );

  return (
    <Show when={visible()}>
      <SelectItemPlain {...itemProps} />
    </Show>
  );
}
