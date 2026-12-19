// Port of packages/react/src/select/group/SelectGroup.tsx
// Solid: a plain function component; the component's `ref` stays in the element props. The context
// value is a static object with a `labelId` getter, and the element renders inside the provider.
import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import type { BaseUIComponentProps } from '../../internals/types';
import { SelectGroupContext } from './SelectGroupContext';
import { useRenderElement } from '../../internals/useRenderElement';
import { useSelectFilterImpl } from '../filter-root/SelectFilterContext';

export function SelectGroupPlain(componentProps: SelectGroup.Props): JSX.Element {
  const elementProps = omit(componentProps, 'render', 'class', 'style');

  const [labelId, setLabelId] = signal<string | undefined>(undefined);

  const contextValue: SelectGroupContext = {
    get labelId() {
      return labelId();
    },
    setLabelId: (action) => {
      setLabelId(action as any);
    },
  };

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
