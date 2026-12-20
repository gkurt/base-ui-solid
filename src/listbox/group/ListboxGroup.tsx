// Port of packages/react/src/listbox/group/ListboxGroup.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The
// element renders inside the provider, so `Listbox.GroupLabel` resolves the context. Without a
// `render` prop, the element is rendered with its attributes bound directly (Solid-only, see
// `CheckboxRoot`).
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { useRenderElement } from '../../internals/useRenderElement';
import {
  createDirectProps,
  getOtherPropKeys,
  isDefaultRender,
  spreadOtherProps,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { EMPTY_OBJECT, NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { ListboxGroupContext } from './ListboxGroupContext';

/**
 * Groups related listbox items with the corresponding label.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Listbox](https://base-ui.com/react/components/listbox)
 */
export function ListboxGroup(componentProps: ListboxGroup.Props): JSX.Element {
  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const contextValue: ListboxGroupContext = {
    setLabelId: (action) => {
      setLabelId(action as any);
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, GROUP_DIRECT_PROPS);
  if (otherKeys !== undefined && isDefaultRender(componentProps)) {
    const ref = useMergedRefs<HTMLElement>(untrack(() => componentProps.ref) as any, null);
    // Solid: created as the provider's child, so the children resolve the context.
    const renderFastPath = () => {
      const element = (
        <div
          role="group"
          aria-labelledby={labelId()}
          class={resolveClassName(componentProps.class as any, EMPTY_OBJECT)}
          style={resolveStyle(componentProps.style as any, EMPTY_OBJECT)}
          ref={ref ?? NOOP}
        >
          {componentProps.children}
        </div>
      ) as HTMLDivElement;
      spreadOtherProps(element, componentProps, otherKeys, GROUP_DIRECT_PROPS);
      return element;
    };
    return <ListboxGroupContext value={contextValue}>{renderFastPath()}</ListboxGroupContext>;
  }

  const elementProps = omit(componentProps, 'class', 'render', 'style');

  // Solid: rendered inside the provider, so the children resolve the context.
  const renderElement = () =>
    useRenderElement('div', componentProps, {
      props: [
        {
          role: 'group',
          get 'aria-labelledby'() {
            return labelId();
          },
        },
        elementProps,
      ],
    });

  return <ListboxGroupContext value={contextValue}>{renderElement()}</ListboxGroupContext>;
}

const GROUP_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['role', 'aria-labelledby'],
);

export interface ListboxGroupState {}

export interface ListboxGroupProps extends BaseUIComponentProps<'div', ListboxGroupState> {}

export namespace ListboxGroup {
  export type State = ListboxGroupState;
  export type Props = ListboxGroupProps;
}
