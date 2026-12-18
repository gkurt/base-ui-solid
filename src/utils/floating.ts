import {
  arrow as arrowMw,
  autoUpdate,
  computePosition,
  flip,
  hide,
  limitShift,
  offset,
  shift,
  size,
  type Placement,
} from '@floating-ui/dom';
import { createEffect, createSignal, onCleanup, type Accessor, type JSX } from 'solid-js';
import type { Align, Side } from './types';

export interface AnchorPositioningOptions {
  anchor: Accessor<Element | undefined | null>;
  floating: Accessor<HTMLElement | undefined>;
  arrow?: Accessor<HTMLElement | undefined>;
  enabled: Accessor<boolean>;
  side: Accessor<Side>;
  align: Accessor<Align>;
  sideOffset: Accessor<number>;
  alignOffset: Accessor<number>;
  collisionPadding: Accessor<number>;
  positionMethod?: Accessor<'absolute' | 'fixed'>;
  direction?: Accessor<'ltr' | 'rtl'>;
}

function toPlacement(side: Side, align: Align, rtl: boolean): Placement {
  let physical: 'top' | 'bottom' | 'left' | 'right';
  if (side === 'inline-start') physical = rtl ? 'right' : 'left';
  else if (side === 'inline-end') physical = rtl ? 'left' : 'right';
  else physical = side;
  return (align === 'center' ? physical : `${physical}-${align}`) as Placement;
}

/** Port of Base UI's `useAnchorPositioning` on top of @floating-ui/dom. */
export function createAnchorPositioning(options: AnchorPositioningOptions) {
  const [x, setX] = createSignal(0);
  const [y, setY] = createSignal(0);
  const [placement, setPlacement] = createSignal<Placement>('bottom');
  const [arrowX, setArrowX] = createSignal<number | undefined>();
  const [arrowY, setArrowY] = createSignal<number | undefined>();
  const [anchorHidden, setAnchorHidden] = createSignal(false);
  const [vars, setVars] = createSignal<Record<string, string>>({});
  const [positioned, setPositioned] = createSignal(false);

  createEffect(() => {
    const anchor = options.anchor();
    const floating = options.floating();
    if (!options.enabled() || !anchor || !floating) {
      setPositioned(false);
      return;
    }
    const strategy = options.positionMethod?.() ?? 'absolute';
    const arrowEl = options.arrow?.();
    const update = () => {
      computePosition(anchor, floating, {
        strategy,
        placement: toPlacement(options.side(), options.align(), options.direction?.() === 'rtl'),
        middleware: [
          offset({ mainAxis: options.sideOffset(), alignmentAxis: options.alignOffset() }),
          flip({ padding: options.collisionPadding() }),
          shift({ padding: options.collisionPadding(), limiter: limitShift() }),
          size({
            padding: options.collisionPadding(),
            apply({ availableWidth, availableHeight, rects }) {
              setVars({
                '--available-width': `${availableWidth}px`,
                '--available-height': `${availableHeight}px`,
                '--anchor-width': `${rects.reference.width}px`,
                '--anchor-height': `${rects.reference.height}px`,
              });
            },
          }),
          arrowEl ? arrowMw({ element: arrowEl, padding: 5 }) : undefined,
          hide(),
        ],
      }).then((result) => {
        setX(result.x);
        setY(result.y);
        setPlacement(result.placement);
        setArrowX(result.middlewareData.arrow?.x);
        setArrowY(result.middlewareData.arrow?.y);
        setAnchorHidden(!!result.middlewareData.hide?.referenceHidden);
        setPositioned(true);
      });
    };
    const cleanup = autoUpdate(anchor, floating, update);
    onCleanup(cleanup);
  });

  const renderedSide = (): Side => placement().split('-')[0] as Side;
  const renderedAlign = (): Align => (placement().split('-')[1] as Align | undefined) ?? 'center';

  const transformOrigin = () => {
    const side = renderedSide();
    const ax = arrowX();
    const ay = arrowY();
    const xo = ax != null ? `${ax}px` : 'center';
    const yo = ay != null ? `${ay}px` : 'center';
    switch (side) {
      case 'top':
        return `${xo} 100%`;
      case 'bottom':
        return `${xo} 0`;
      case 'left':
        return `100% ${yo}`;
      default:
        return `0 ${yo}`;
    }
  };

  const floatingStyles = (): JSX.CSSProperties => ({
    position: options.positionMethod?.() ?? 'absolute',
    left: '0',
    top: '0',
    transform: `translate(${Math.round(x())}px, ${Math.round(y())}px)`,
    '--transform-origin': transformOrigin(),
    ...vars(),
  });

  const arrowStyles = (): JSX.CSSProperties => {
    const s: JSX.CSSProperties = { position: 'absolute' };
    if (arrowX() != null) s.left = `${arrowX()}px`;
    if (arrowY() != null) s.top = `${arrowY()}px`;
    return s;
  };

  return { floatingStyles, arrowStyles, side: renderedSide, align: renderedAlign, anchorHidden, positioned };
}
