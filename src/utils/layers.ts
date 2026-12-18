import { createEffect, type Accessor } from 'solid-js';
import { contains } from './misc';

export type DismissReason = 'outside-press' | 'escape-key';

interface Layer {
  elements: () => (Element | undefined | null)[];
  outsidePress: () => boolean;
  onDismiss: (reason: DismissReason, event: Event) => void;
}

const stack: Layer[] = [];
let listening = false;

function onPointerDown(event: PointerEvent | MouseEvent) {
  const target = event.target;
  // Walk from the topmost layer down; dismiss until we reach a layer containing the target.
  for (let i = stack.length - 1; i >= 0; i--) {
    const layer = stack[i];
    if (layer.elements().some((el) => contains(el as Element, target))) break;
    if (!layer.outsidePress()) break;
    layer.onDismiss('outside-press', event);
  }
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  event.stopPropagation();
  top.onDismiss('escape-key', event);
}

function ensureListeners() {
  if (listening) return;
  listening = true;
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown);
}

/**
 * A dismissable layer (outside press + Escape), stacked so nested popups close top-down.
 * Equivalent of the floating-ui `useDismiss` interaction Base UI uses.
 */
export function createDismissableLayer(options: {
  enabled: Accessor<boolean>;
  elements: () => (Element | undefined | null)[];
  outsidePress?: Accessor<boolean>;
  onDismiss: (reason: DismissReason, event: Event) => void;
}) {
  createEffect(options.enabled, (enabled) => {
    if (!enabled) return;
    ensureListeners();
    const layer: Layer = {
      elements: options.elements,
      outsidePress: options.outsidePress ?? (() => true),
      onDismiss: options.onDismiss,
    };
    stack.push(layer);
    return () => {
      const i = stack.indexOf(layer);
      if (i !== -1) stack.splice(i, 1);
    };
  });
}

let lockCount = 0;
let previous: { overflow: string; paddingRight: string } | undefined;

/** Reference-counted body scroll lock used by modal popups. */
export function createScrollLock(enabled: Accessor<boolean>) {
  createEffect(enabled, (isEnabled) => {
    if (!isEnabled) return;
    const html = document.documentElement;
    if (lockCount === 0) {
      const scrollbar = window.innerWidth - html.clientWidth;
      previous = { overflow: html.style.overflow, paddingRight: html.style.paddingRight };
      html.style.overflow = 'hidden';
      if (scrollbar > 0) html.style.paddingRight = `${scrollbar}px`;
    }
    lockCount++;
    return () => {
      lockCount--;
      if (lockCount === 0 && previous) {
        html.style.overflow = previous.overflow;
        html.style.paddingRight = previous.paddingRight;
      }
    };
  });
}
