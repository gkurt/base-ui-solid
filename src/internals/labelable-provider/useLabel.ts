// Port of packages/react/src/internals/labelable-provider/useLabel.ts
// Solid: `params` fields that change are read lazily (getters), and the result is a live props
// object (`id` and `for` are getters). Events are native DOM events.
import { untrack, type Accessor } from 'solid-js';
import type { IdProp } from '../../base-utils/useId';
import { isHTMLElement, isShadowRoot } from '@floating-ui/utils/dom';
import { ownerDocument } from '../../base-utils/owner';
import { closest, getTarget } from '../../base-utils/shadowDom';
import { useRegisteredLabelId } from '../../utils/useRegisteredLabelId';
import { useLabelableContext } from './LabelableContext';

type SetStateAction<T> = T | ((prev: T) => T);

export function useLabel(params: UseLabelParameters = {}): UseLabelReturnValue {
  // Solid: `native` picks the shape of the returned props, so it is read once at setup (the
  // rendered element does not change after setup either).
  const native = untrack(() => params.native ?? false);
  const labelsFieldControl = () => params.labelsFieldControl ?? true;

  const labelableContext = useLabelableContext();
  const { setLabelId: setContextLabelId } = labelableContext;

  const syncLabelId = (nextLabelId: SetStateAction<string | undefined>) => {
    if (labelsFieldControl()) {
      setContextLabelId(nextLabelId);
    }
    params.setLabelId?.(nextLabelId);
  };

  const id: Accessor<string | undefined> = useRegisteredLabelId(
    {
      get id() {
        return params.id;
      },
      get render() {
        return params.render;
      },
    },
    syncLabelId,
  );

  const resolvedControlId = () => labelableContext.controlId ?? params.fallbackControlId;

  function focusControl(event: MouseEvent) {
    const controlId = resolvedControlId();
    if (params.focusControl) {
      params.focusControl(event, controlId);
      return;
    }

    if (!controlId) {
      return;
    }

    const controlElement = getControlById(event.currentTarget as Element, controlId);
    if (isHTMLElement(controlElement)) {
      focusElementWithVisible(controlElement);
    }
  }

  function handleInteraction(event: MouseEvent) {
    const target = getTarget(event) as HTMLElement | null;
    if (closest(target, 'button,input,select,textarea')) {
      return;
    }

    // Prevent text selection when double clicking label.
    if (!event.defaultPrevented && event.detail > 1) {
      event.preventDefault();
    }

    if (native) {
      return;
    }

    focusControl(event);
  }

  // Solid: `for` instead of React's `htmlFor`.
  return native
    ? {
        get id() {
          return id();
        },
        get for() {
          return resolvedControlId();
        },
        onMouseDown: handleInteraction,
      }
    : {
        get id() {
          return id();
        },
        onClick: handleInteraction,
        onPointerDown(event: PointerEvent) {
          event.preventDefault();
        },
      };
}

export interface UseLabelParameters {
  id?: IdProp;
  /**
   * The label's `render` prop. An id on the render element replaces `id`.
   */
  render?: unknown;
  /**
   * Control id used when no labelable context control id exists.
   */
  fallbackControlId?: string | undefined;
  /**
   * Whether the rendered element is a native `<label>`.
   * @default false
   */
  native?: boolean | undefined;
  /**
   * Additional callback to sync the current label id with local component state/store.
   */
  setLabelId?: ((value: SetStateAction<string | undefined>) => void) | undefined;
  /**
   * Custom focus handler for non-native labels.
   * If omitted, focus behavior targets the resolved control id.
   */
  focusControl?: ((event: MouseEvent, controlId: string | undefined) => void) | undefined;
  /**
   * Whether the label also labels the control of an enclosing Field. Set to `false` for a
   * component that isn't a Field control, so its label doesn't replace the Field's.
   * @default true
   */
  labelsFieldControl?: boolean | undefined;
}

export type UseLabelReturnValue = {
  id?: string | undefined;
  for?: string | undefined;
  onClick?: ((event: MouseEvent) => void) | undefined;
  onMouseDown?: ((event: MouseEvent) => void) | undefined;
  onPointerDown?: ((event: PointerEvent) => void) | undefined;
};

export function getControlById(label: Element, id: string) {
  let root = label.getRootNode();
  while (isShadowRoot(root)) {
    const element = root.getElementById(id);
    if (element) {
      return element;
    }
    root = root.host.getRootNode();
  }
  return ownerDocument(label).getElementById(id);
}

export function focusElementWithVisible(element: HTMLElement) {
  element.focus({
    // Available from Chrome 144+ (January 2026).
    // Safari and Firefox already support it.
    focusVisible: true,
  } as FocusOptions);
}
