// Port of packages/react/src/internals/resolvePopupLabel.ts
// Solid: `render` is a tag name or a function, never an element whose props could be read, so
// upstream's `React.isValidElement(render)` branch (and `unwrapLazyRenderProp`) has no
// counterpart and `renderedElementProps` is always `undefined`.

interface PopupLabelProps {
  'aria-label'?: string | undefined;
  'aria-labelledby'?: string | undefined;
  render?: unknown;
}

export function resolvePopupLabel(
  props: PopupLabelProps,
  activeTriggerElement: Element | null,
  activeTriggerId: string | null,
) {
  const ariaLabel = props['aria-label'];
  let ariaLabelledBy = props['aria-labelledby'];

  if (ariaLabelledBy == null && !ariaLabel) {
    // Prefer the element's live id: a `render` element's own id wins over the registered one.
    ariaLabelledBy = activeTriggerElement
      ? activeTriggerElement.id || undefined
      : activeTriggerId || undefined;
  }

  return ariaLabelledBy;
}
