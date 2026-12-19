// Port of packages/react/src/select/filter-root/SelectFilterPopup.tsx
// Solid: a plain function component; `ref` stays in the props. The popup's own props are getters,
// and `initialFocus` reads the store when the focus manager calls it.
import type { JSX } from '@solidjs/web';
import { useFilterDropdownPopup } from '../../filter-dropdown/popup/useFilterDropdownPopup';
import { useFilterDropdownRootContext } from '../../filter-dropdown/root/FilterDropdownRootContext';
import { SelectPopupPlain } from '../popup/SelectPopup';
import type { SelectPopupProps } from '../popup/SelectPopup';
import { useSelectRootContext } from '../root/SelectRootContext';
import { useLabelableContext } from '../../internals/labelable-provider/LabelableContext';
import { resolveAriaLabelledBy } from '../../utils/resolveAriaLabelledBy';
import { mergeProps } from '../../merge-props';
import { resolvePopupLabel } from '../../internals/resolvePopupLabel';
import { useSelectFilterNavigationContext } from './SelectFilterContext';

/**
 * A container for the filter input and the option list.
 * Renders a `<div>` element with a `dialog` role.
 */
export function SelectFilterPopup(props: SelectPopupProps): JSX.Element {
  const store = useSelectRootContext();
  const { focusOwnerRef } = useFilterDropdownRootContext();
  const { virtualPressRef } = useSelectFilterNavigationContext();
  const labelable = useLabelableContext();

  const id = store.useState('id');
  const labelId = store.useState('labelId');
  const triggerElement = store.useState('triggerElement');

  // A select's list is always vertical.
  const interactionProps = useFilterDropdownPopup('vertical', 'Select');

  // The input holds real focus; the popup is never the focus target. A tap would raise the
  // on-screen keyboard, but a screen reader press (such as an iOS VoiceOver double-tap) still
  // reports a touch and needs the input focused.
  const initialFocus = () => {
    const openMethod = store.state.openMethod;
    const touchOpen = (openMethod === 'touch' || openMethod === 'pen') && !virtualPressRef.current;
    return touchOpen ? false : (focusOwnerRef.current ?? false);
  };

  const popupProps = mergeProps<SelectPopupProps>(
    interactionProps,
    {
      get id() {
        const currentId = id();
        return currentId === undefined ? undefined : `${currentId}-popup`;
      },
      get 'aria-labelledby'() {
        return resolvePopupLabel(
          props as Parameters<typeof resolvePopupLabel>[0],
          null,
          resolveAriaLabelledBy(labelable.labelId, labelId()) ?? triggerElement()?.id ?? null,
        );
      },
      // `Select.List` carries the listbox semantics.
      'aria-multiselectable': undefined,
      'aria-readonly': undefined,
    },
    props,
  );

  return <SelectPopupPlain {...popupProps} role="dialog" initialFocus={initialFocus} />;
}
