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
import { createEffect, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../base-utils/signal';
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
  const [x, setX] = signal(0);
  const [y, setY] = signal(0);
  const [placement, setPlacement] = signal<Placement>('bottom');
  const [arrowX, setArrowX] = signal<number | undefined>(undefined);
  const [arrowY, setArrowY] = signal<number | undefined>(undefined);
  const [anchorHidden, setAnchorHidden] = signal(false);
  const [vars, setVars] = signal<Record<string, string>>({});
  const [positioned, setPositioned] = signal(false);

  // Solid 2.0 split effect: the compute phase reads every input (so changes re-run it),
  // the apply phase starts floating-ui's autoUpdate and returns its cleanup.
  createEffect(
    () => ({
      anchor: options.anchor(),
      floating: options.floating(),
      enabled: options.enabled(),
      arrowEl: options.arrow?.(),
      strategy: options.positionMethod?.() ?? 'absolute',
      placement: toPlacement(options.side(), options.align(), options.direction?.() === 'rtl'),
      sideOffset: options.sideOffset(),
      alignOffset: options.alignOffset(),
      padding: options.collisionPadding(),
    }),
    (o) => {
      if (!o.enabled || !o.anchor || !o.floating) {
        setPositioned(false);
        return;
      }
      const { anchor, floating } = o;
      const update = () => {
        computePosition(anchor, floating, {
          strategy: o.strategy,
          placement: o.placement,
          middleware: [
            offset({ mainAxis: o.sideOffset, alignmentAxis: o.alignOffset }),
            flip({ padding: o.padding }),
            shift({ padding: o.padding, limiter: limitShift() }),
            size({
              padding: o.padding,
              apply({ availableWidth, availableHeight, rects }) {
                setVars({
                  '--available-width': `${availableWidth}px`,
                  '--available-height': `${availableHeight}px`,
                  '--anchor-width': `${rects.reference.width}px`,
                  '--anchor-height': `${rects.reference.height}px`,
                });
              },
            }),
            o.arrowEl ? arrowMw({ element: o.arrowEl, padding: 5 }) : undefined,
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
      return autoUpdate(anchor, floating, update);
    },
  );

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
