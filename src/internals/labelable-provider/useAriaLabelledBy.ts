// Port of packages/react/src/internals/labelable-provider/useAriaLabelledBy.ts
// Solid: the changing arguments are accessors and the result is an accessor.
import { createEffect, untrack, type Accessor } from 'solid-js';
import { signal } from '../../base-utils/signal';
import { useBaseUiId } from '../useBaseUiId';

export function useAriaLabelledBy(
  explicitAriaLabelledBy: Accessor<string | undefined>,
  labelId: Accessor<string | undefined>,
  labelSourceRef: { current: LabelSource | null },
  enableFallback: Accessor<boolean> = () => true,
  labelSourceId?: Accessor<string | undefined>,
  ariaLabel?: Accessor<string | undefined>,
): Accessor<string | undefined> {
  const [fallbackAriaLabelledBy, setFallbackAriaLabelledBy] = signal<string | undefined>();

  const generatedLabelId = useBaseUiId(() => {
    const sourceId = labelSourceId?.();
    return sourceId ? `${sourceId}-label` : undefined;
  });
  // A non-blank `aria-label` wins over any associated label, as it does on native inputs.
  const hasAriaLabel = () => Boolean(ariaLabel?.()?.trim());
  const implicitLabelId = () => (hasAriaLabel() ? undefined : labelId());
  const ariaLabelledBy = () =>
    explicitAriaLabelledBy() ?? implicitLabelId() ?? fallbackAriaLabelledBy();

  // Fallback for <span> controls labelled by wrapping/sibling native <label>.
  // Run after every commit so DOM association changes (e.g. label mount/unmount)
  // are reflected even when props/state deps are unchanged.
  // Solid: there is no "after every commit" effect. This runs after mount and whenever an input
  // it reads changes; a label added or removed elsewhere in the DOM without any of them changing
  // is not picked up.
  createEffect(
    () =>
      [
        explicitAriaLabelledBy(),
        labelId(),
        hasAriaLabel(),
        enableFallback(),
        generatedLabelId(),
      ] as const,
    ([explicit, label, hasLabel, fallbackEnabled, generatedId]) => {
      const nextAriaLabelledBy =
        explicit || label || hasLabel || !fallbackEnabled
          ? undefined
          : getAriaLabelledBy(labelSourceRef.current, generatedId);

      if (untrack(fallbackAriaLabelledBy) !== nextAriaLabelledBy) {
        setFallbackAriaLabelledBy(nextAriaLabelledBy);
      }
    },
  );

  return ariaLabelledBy;
}

function getAriaLabelledBy(labelSource?: LabelSource | null, generatedLabelId?: string) {
  const label = findAssociatedLabel(labelSource);
  if (!label) {
    return undefined;
  }

  if (!label.id && generatedLabelId) {
    label.id = generatedLabelId;
  }

  return label.id || undefined;
}

function findAssociatedLabel(labelSource?: LabelSource | null) {
  if (!labelSource) {
    return undefined;
  }

  // Fast path before the expensive `.labels` read.
  const parent = labelSource.parentElement;
  if (parent && parent.tagName === 'LABEL') {
    return parent as HTMLLabelElement;
  }

  const controlId = labelSource.id;
  if (controlId) {
    const nextSibling = labelSource.nextElementSibling as HTMLLabelElement | null;
    if (nextSibling && nextSibling.htmlFor === controlId) {
      return nextSibling;
    }
  }

  const labels = labelSource.labels;
  return labels && labels[0];
}

type LabelSource = HTMLElement & { labels?: NodeListOf<HTMLLabelElement> | null | undefined };
