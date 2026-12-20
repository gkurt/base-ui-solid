// Port of packages/react/src/toolbar/group/ToolbarGroup.tsx
// Solid: the element renders inside the provider so the children resolve the context.
// Solid-only: without a `render` prop the element is rendered with its attributes bound directly
// and the user's other props spread separately (see `utils/directProps.ts`).
import { isStatic, omit, untrack } from 'solid-js';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import type { JSX } from '@solidjs/web';
import { useRenderElement } from '../../internals/useRenderElement';
import type { BaseUIComponentProps } from '../../internals/types';
import { useToolbarRootContext } from '../root/ToolbarRootContext';
import type { ToolbarRootState } from '../root/ToolbarRoot';
import { ToolbarGroupContext } from './ToolbarGroupContext';

/**
 * Groups several toolbar items or toggles.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Toolbar](https://base-ui.com/react/components/toolbar)
 */
export function ToolbarGroup(componentProps: ToolbarGroup.Props): JSX.Element {
  const rootContext = useToolbarRootContext();

  const disabled = () => rootContext.disabled || (componentProps.disabled ?? false);

  const contextValue: ToolbarGroupContext = {
    get disabled() {
      return disabled();
    },
  };

  const state: ToolbarRootState = {
    get disabled() {
      return disabled();
    },
    get orientation() {
      return rootContext.orientation;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  const renderElement = () =>
    untrack(() => {
      if (directPath) {
        const element = (
          <div
            role="group"
            data-disabled={disabled() ? '' : undefined}
            data-orientation={rootContext.orientation}
            class={resolveClassName(componentProps.class as any, state)}
            style={resolveStyle(componentProps.style as any, state)}
            ref={useMergedRefs<HTMLElement>(componentProps.ref as any, undefined) ?? undefined}
          >
            {componentProps.children}
          </div>
        ) as HTMLElement;
        spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
        return element;
      }
      return useRenderElement('div', componentProps, {
        state,
        props: [{ role: 'group' }, omit(componentProps, 'class', 'disabled', 'render', 'style')],
      });
    });

  return <ToolbarGroupContext value={contextValue}>{renderElement()}</ToolbarGroupContext>;
}

const DIRECT_PROPS = createDirectProps(
  ['class', 'disabled', 'render', 'style', 'ref', 'children'],
  ['role', 'data-disabled', 'data-orientation'],
);

export interface ToolbarGroupState extends ToolbarRootState {}

export interface ToolbarGroupProps extends BaseUIComponentProps<'div', ToolbarGroupState> {
  /**
   * When `true` all toolbar items in the group are disabled.
   * @default false
   */
  disabled?: boolean | undefined;
}

export namespace ToolbarGroup {
  export type State = ToolbarGroupState;
  export type Props = ToolbarGroupProps;
}
