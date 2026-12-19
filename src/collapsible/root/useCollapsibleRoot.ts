// Port of packages/react/src/collapsible/root/useCollapsibleRoot.ts
// Solid: `parameters` fields are read lazily (pass getters). The return value is a static object
// whose reactive fields are getters (it is also the `CollapsibleRootContext` value), so it never
// needs re-creating like upstream's `useMemo`.
import { untrack } from 'solid-js';
import { useControlled } from '../../base-utils/useControlled';
import { signal } from '../../base-utils/signal';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { createChangeEventDetails } from '../../internals/createBaseUIEventDetails';
import { REASONS } from '../../internals/reasons';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { CollapsibleRoot, CollapsibleRootState } from './CollapsibleRoot';

type SetStateAction<T> = T | ((prev: T) => T);

export function useCollapsibleRoot(
  parameters: UseCollapsibleRootParameters,
): UseCollapsibleRootReturnValue {
  const [open, setOpen] = useControlled({
    controlled: () => parameters.open,
    default: untrack(() => parameters.defaultOpen ?? false),
    name: 'Collapsible',
    state: 'open',
  });

  const { mounted, setMounted, transitionStatus } = useTransitionStatus(open, true, true);

  const defaultPanelId = useBaseUiId();
  // `undefined` uses the initial generated fallback; `null` means the panel unmounted.
  const [registeredPanelId, setPanelIdState] = signal<string | null | undefined>(undefined);
  const panelId = () => {
    const registered = registeredPanelId();
    return registered === null ? undefined : (registered ?? defaultPanelId());
  };

  const handleTrigger = (event: MouseEvent | KeyboardEvent) => {
    // Solid: read like an event handler (untracked); `useControlled` returns the latest write.
    const nextOpen = !untrack(open);
    const eventDetails = createChangeEventDetails(REASONS.triggerPress, event);

    parameters.onOpenChange(nextOpen, eventDetails);

    if (eventDetails.isCanceled) {
      return;
    }

    setOpen(nextOpen);
  };

  const state: CollapsibleRootState = {
    get open() {
      return open();
    },
    get disabled() {
      return parameters.disabled;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  return {
    get defaultPanelId() {
      return defaultPanelId();
    },
    get disabled() {
      return parameters.disabled;
    },
    handleTrigger,
    get mounted() {
      return mounted();
    },
    onOpenChange: (nextOpen, eventDetails) => parameters.onOpenChange(nextOpen, eventDetails),
    get open() {
      return open();
    },
    get panelId() {
      return panelId();
    },
    setMounted,
    setOpen,
    setPanelIdState,
    state,
    get transitionStatus() {
      return transitionStatus();
    },
  };
}

export interface UseCollapsibleRootParameters {
  /**
   * Whether the collapsible panel is currently open.
   *
   * To render an uncontrolled collapsible, use the `defaultOpen` prop instead.
   */
  open?: boolean | undefined;
  /**
   * Whether the collapsible panel is initially open.
   *
   * To render a controlled collapsible, use the `open` prop instead.
   * @default false
   */
  defaultOpen?: boolean | undefined;
  /**
   * Event handler called when the panel is opened or closed.
   */
  onOpenChange: (open: boolean, eventDetails: CollapsibleRoot.ChangeEventDetails) => void;
  /**
   * Whether the component should ignore user interaction.
   * @default false
   */
  disabled: boolean;
}

export interface UseCollapsibleRootReturnValue {
  defaultPanelId: string | undefined;
  /**
   * Whether the component should ignore user interaction.
   */
  disabled: boolean;
  handleTrigger: (event: MouseEvent | KeyboardEvent) => void;
  /**
   * Whether the collapsible panel is mounted for transition and hidden-state
   * purposes. This can be `false` while the element remains in the DOM when
   * `keepMounted` or `hiddenUntilFound` is enabled.
   */
  mounted: boolean;
  onOpenChange: (open: boolean, eventDetails: CollapsibleRoot.ChangeEventDetails) => void;
  /**
   * Whether the collapsible panel is currently open.
   */
  open: boolean;
  panelId: string | undefined;
  setMounted: (nextMounted: boolean) => void;
  setOpen: (open: boolean) => void;
  setPanelIdState: (value: SetStateAction<string | null | undefined>) => void;
  state: CollapsibleRootState;
  transitionStatus: TransitionStatus;
}
