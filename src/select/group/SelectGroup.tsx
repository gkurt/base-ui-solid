// Port of packages/react/src/select/group/SelectGroup.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The context
// value is a static object with a `labelId` getter, and the element renders inside the provider.
// Without a `render` prop, the element is rendered with its attributes bound directly (Solid-only,
// see `CheckboxRoot`).
import { omit, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { SelectGroupContext } from './SelectGroupContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { EMPTY_OBJECT, NOOP } from '../../base-utils/empty';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import {
  createDirectProps,
  getOtherPropKeys,
  spreadOtherProps,
  isDefaultRender,
} from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { useSelectFilterImpl } from '../filter-root/SelectFilterContext';

export function SelectGroupPlain(componentProps: SelectGroup.Props): JSX.Element {
  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const contextValue: SelectGroupContext = {
    get labelId() {
      return labelId();
    },
    setLabelId: (action) => {
      setLabelId(action as any);
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, GROUP_DIRECT_PROPS);
  if (
    otherKeys !== undefined &&
    isDefaultRender(componentProps)
  ) {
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
    return <SelectGroupContext value={contextValue}>{renderFastPath()}</SelectGroupContext>;
  }

  const elementProps = omit(componentProps, 'render', 'class', 'style');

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

  return <SelectGroupContext value={contextValue}>{renderElement()}</SelectGroupContext>;
}

const GROUP_DIRECT_PROPS = createDirectProps(
  ['render', 'class', 'style', 'ref', 'children'],
  ['role', 'aria-labelledby'],
);

/**
 * Groups related select items with the corresponding label.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Select](https://base-ui.com/react/components/select)
 */
export function SelectGroup(props: SelectGroup.Props): JSX.Element {
  const Group = useSelectFilterImpl()?.Group ?? SelectGroupPlain;
  return <Group {...props} />;
}

export interface SelectGroupState {}

export interface SelectGroupProps extends BaseUIComponentProps<'div', SelectGroupState> {}

export namespace SelectGroup {
  export type State = SelectGroupState;
  export type Props = SelectGroupProps;
}
