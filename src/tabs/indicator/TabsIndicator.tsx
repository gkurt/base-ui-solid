// Port of packages/react/src/tabs/indicator/TabsIndicator.tsx
// Solid:
// - Upstream measures during render and re-renders on resize (`useForcedRerendering`). Here the
//   measurement is a memo that tracks the selected value, the tab map, the list element and a
//   version signal bumped by the list's resize observer.
// - Upstream measures with a `null` list element while hydrating (it is set from a ref after the
//   commit), so it renders what the server did. Here the list element is known while hydrating,
//   so the measurement waits for `useIsHydrating`: Solid doesn't write attributes while
//   hydrating, and a measured `hidden`/`style` would otherwise keep the server's values.
// - `renderBeforeHydration` is read once, at setup.
// - Upstream returns `null` without a value; here the element renders inside `<Show>`.
// - Solid-only: without a `render` prop the element is rendered with its attributes bound directly
//   and the user's other props spread separately (see `utils/directProps.ts`). The style layers
//   are still merged with `mergeProps`.
import { createMemo, isStatic, omit, onSettled, Show, untrack } from 'solid-js';
import { isServer } from '@solidjs/web';
import { PrehydrationScript } from '../../internals/PrehydrationScript';
import { useIsHydrating } from '../../utils/useIsHydrating';
import { script as prehydrationScript } from './prehydrationScript.min';
import { useMergedRefs } from '../../base-utils/useMergedRefs';
import { createDirectProps, getOtherPropKeys, spreadOtherProps } from '../../utils/directProps';
import { resolveClassName } from '../../utils/resolveClassName';
import { resolveStyle } from '../../utils/resolveStyle';
import { mergeProps } from '../../merge-props';
import type { JSX } from '@solidjs/web';
import { ownerWindow } from '../../base-utils/owner';
import { signal } from '../../base-utils/signal';
import { useRenderElement } from '../../internals/useRenderElement';
import { getCssDimensions } from '../../utils/getCssDimensions';
import { getElementTransform } from '../../utils/getElementTransform';
import { getLayoutOffset } from '../../internals/composite/composite';
import type { BaseUIComponentProps, HTMLProps } from '../../internals/types';
import type { TabsRoot, TabsRootState } from '../root/TabsRoot';
import { useTabsRootContext } from '../root/TabsRootContext';
import { tabsStateAttributesMapping } from '../root/stateAttributesMapping';
import { useTabsListContext } from '../list/TabsListContext';
import type { TabsTab } from '../tab/TabsTab';
import * as TabsIndicatorCssVars from './TabsIndicatorCssVars';

const stateAttributesMapping = {
  ...tabsStateAttributesMapping,
  activeTabPosition: () => null,
  activeTabSize: () => null,
};

// `offsetLeft`/`offsetTop` are rounded to whole pixels and the error can compound
// across the offset parent chain.
const MAX_LAYOUT_ROUNDING_ERROR = 2;

/**
 * A visual indicator that can be styled to match the position of the currently active tab.
 * Renders a `<span>` element.
 *
 * Documentation: [Base UI Tabs](https://base-ui.com/react/components/tabs)
 */
export function TabsIndicator(componentProps: TabsIndicator.Props): JSX.Element {
  const rootContext = useTabsRootContext();
  const { getTabElementBySelectedValue } = rootContext;

  const listContext = useTabsListContext();
  const { registerIndicatorUpdateListener } = listContext;

  // Solid: `useForcedRerendering` -> a version signal the measurement tracks.
  const [version, setVersion] = signal(0);
  const rerender = () => setVersion((v) => v + 1);

  onSettled(() => {
    return registerIndicatorUpdateListener(rerender);
  });

  const isHydrating = useIsHydrating();

  const measurement = createMemo(() => {
    version();
    const value = rootContext.value;
    const tabsListElement = isHydrating() ? null : listContext.tabsListElement;

    let activeTabPosition: TabsTab.Position | null = null;
    let activeTabSize: TabsTab.Size | null = null;
    let style: JSX.CSSProperties | undefined;

    if (value != null && tabsListElement != null) {
      const activeTab = getTabElementBySelectedValue(value);

      if (activeTab != null) {
        const { width, height } = getCssDimensions(activeTab);
        const { width: tabListWidth, height: tabListHeight } = getCssDimensions(tabsListElement);
        const tabRect = activeTab.getBoundingClientRect();
        const tabsListRect = tabsListElement.getBoundingClientRect();
        const scaleX = tabListWidth > 0 ? tabsListRect.width / tabListWidth : 1;
        const scaleY = tabListHeight > 0 ? tabsListRect.height / tabListHeight : 1;

        // Layout offsets are immune to transforms, but lose sub-pixel precision.
        let { left, top } = getLayoutOffset(activeTab, tabsListElement);

        const rectLeft =
          (tabRect.left - tabsListRect.left) / scaleX +
          tabsListElement.scrollLeft -
          tabsListElement.clientLeft;
        const rectTop =
          (tabRect.top - tabsListRect.top) / scaleY +
          tabsListElement.scrollTop -
          tabsListElement.clientTop;

        // The rect-based offset is sub-pixel-precise but is derived from projected viewport
        // geometry: a rotation, skew, flip, perspective, or 3D transform on the tab or any
        // ancestor warps it beyond what the scale division can undo. When it agrees with the
        // layout offset (up to layout rounding), no distortion is in effect and the more
        // precise value is safe to use. A tab list scaled to zero divides by zero just above,
        // and the resulting `NaN`/`Infinity` fails this same check, leaving the layout offset
        // in place — so a degenerate scale needs no guard of its own.
        //
        // The active tab's own translation moves the rect but not the layout offset, so
        // strip it from the comparison. This lets the indicator follow tab-local animations
        // (e.g. `transform: translateX(12px)` on the selected tab) — the indicator is a
        // sibling of the tab and does not inherit its transform.
        const tabTranslation = getActiveTabTranslation(activeTab);
        if (
          Math.abs(rectLeft - tabTranslation.x - left) <= MAX_LAYOUT_ROUNDING_ERROR &&
          Math.abs(rectTop - tabTranslation.y - top) <= MAX_LAYOUT_ROUNDING_ERROR
        ) {
          left = rectLeft;
          top = rectTop;
        }

        const right = tabsListElement.scrollWidth - left - width;
        const bottom = tabsListElement.scrollHeight - top - height;

        activeTabPosition = { left, right, top, bottom };
        activeTabSize = { width, height };
        style = {
          [TabsIndicatorCssVars.activeTabLeft]: `${left}px`,
          [TabsIndicatorCssVars.activeTabRight]: `${right}px`,
          [TabsIndicatorCssVars.activeTabTop]: `${top}px`,
          [TabsIndicatorCssVars.activeTabBottom]: `${bottom}px`,
          [TabsIndicatorCssVars.activeTabWidth]: `${width}px`,
          [TabsIndicatorCssVars.activeTabHeight]: `${height}px`,
        } as JSX.CSSProperties;
      }
    }

    const displayIndicator =
      activeTabSize != null && activeTabSize.width > 0 && activeTabSize.height > 0;

    return { activeTabPosition, activeTabSize, style, displayIndicator };
  });

  const state: TabsIndicatorState = {
    get orientation() {
      return rootContext.orientation;
    },
    get activeTabPosition() {
      return measurement().activeTabPosition;
    },
    get activeTabSize() {
      return measurement().activeTabSize;
    },
    get tabActivationDirection() {
      return rootContext.tabActivationDirection;
    },
  };

  const otherKeys = getOtherPropKeys(componentProps, DIRECT_PROPS);
  const directPath =
    otherKeys !== undefined &&
    // Other handlers go through the merged path, which makes their events preventable.
    !otherKeys.some((key) => /^on[A-Z]/.test(key)) &&
    isStatic(componentProps, 'render') &&
    untrack(() => componentProps.render) === undefined;

  const renderDirectElement = () => {
    // The merged path's style layers: the measured position, then the user's style.
    const styleProps = mergeProps<{ style?: any }>(
      {
        get style() {
          return measurement().style;
        },
      },
      {
        get style() {
          return resolveStyle(componentProps.style as any, state);
        },
      },
    );
    const element = (
      <span
        role="presentation"
        // do not display the indicator before the layout is settled
        hidden={!measurement().displayIndicator}
        data-orientation={rootContext.orientation}
        data-activation-direction={rootContext.tabActivationDirection}
        class={resolveClassName(componentProps.class as any, state)}
        style={styleProps.style}
        ref={useMergedRefs<HTMLElement>(componentProps.ref as any, undefined) ?? undefined}
      >
        {componentProps.children}
      </span>
    ) as HTMLElement;
    spreadOtherProps(element, componentProps, otherKeys!, DIRECT_PROPS);
    return element;
  };

  const renderElement = () =>
    untrack(() => {
      if (directPath) {
        return renderDirectElement();
      }
      return useRenderElement('span', componentProps, {
        state,
        props: [
          {
            role: 'presentation',
            get style() {
              return measurement().style;
            },
            get hidden() {
              return !measurement().displayIndicator; // do not display the indicator before the layout is settled
            },
          } as HTMLProps,
          omit(componentProps, 'class', 'render', 'renderBeforeHydration', 'style'),
          // React-only: `suppressHydrationWarning`.
        ],
        stateAttributesMapping,
      });
    });

  const renderBeforeHydration = untrack(() => componentProps.renderBeforeHydration) ?? false;

  return (
    <Show when={rootContext.value != null}>
      {renderElement()}
      {renderBeforeHydration && (
        <PrehydrationScript script={isServer ? prehydrationScript : ''} />
      )}
    </Show>
  );
}

const DIRECT_PROPS = createDirectProps(
  ['class', 'render', 'renderBeforeHydration', 'style', 'ref', 'children'],
  ['role', 'hidden', 'data-orientation', 'data-activation-direction'],
);

export interface TabsIndicatorState extends TabsRootState {
  /**
   * The active tab position.
   */
  activeTabPosition: TabsTab.Position | null;
  /**
   * The active tab size.
   */
  activeTabSize: TabsTab.Size | null;
  /**
   * The component orientation.
   */
  orientation: TabsRoot.Orientation;
}

export interface TabsIndicatorProps extends BaseUIComponentProps<'span', TabsIndicatorState> {
  /**
   * Whether to render itself before React hydrates.
   * This minimizes the time that the indicator isn't visible after server-side rendering.
   * @default false
   */
  renderBeforeHydration?: boolean | undefined;
}

export namespace TabsIndicator {
  export type State = TabsIndicatorState;
  export type Props = TabsIndicatorProps;
}

// Returns the active tab's own 2D translation, in CSS pixels: the translation component of
// the computed `transform` matrix plus the `translate` longhand. CSS composes the two as
// `translate → rotate → scale → transform`, so adding them is only exact when no rotation or
// scale is in play. That is enough here: with either of those present the caller's agreement
// check rejects the rect-based offset regardless of the translation, and the tab's layout
// slot is used instead.
function getActiveTabTranslation(element: HTMLElement) {
  const computedStyle = ownerWindow(element).getComputedStyle(element);
  let { x, y } = getElementTransform(element, computedStyle);

  // The `translate` longhand is a separate property and is not reflected in the
  // computed `transform` matrix that `getElementTransform` reads. `getComputedStyle`
  // resolves absolute and font-relative lengths to pixels but keeps percentages, which
  // resolve against the tab's border box.
  const { translate } = computedStyle;
  if (translate && translate !== 'none') {
    const parts = translate.split(' ');
    x += resolveTranslateLength(parts[0], element.offsetWidth);
    y += resolveTranslateLength(parts[1], element.offsetHeight);
  }

  return { x, y };
}

// Resolves a single `translate` longhand component to pixels. Percentages resolve against
// the given border-box size; anything that isn't a plain number or percentage (e.g.
// `calc(...)`) is treated as no translation, so the indicator falls back to the tab's
// layout slot rather than guessing.
function resolveTranslateLength(value: string | undefined, referenceSize: number): number {
  if (!value) {
    return 0;
  }
  const numeric = parseFloat(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  return value.endsWith('%') ? (numeric / 100) * referenceSize : numeric;
}
