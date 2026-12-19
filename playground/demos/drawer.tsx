import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Drawer } from '../../src/drawer';
import './drawer.css';

function BottomDrawer() {
  return (
    <Drawer.Root>
      <Drawer.Trigger class="dr-button">Open bottom drawer</Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Backdrop class="dr-backdrop" />
        <Drawer.Viewport class="dr-viewport">
          <Drawer.Popup class="dr-popup">
            <div class="dr-handle" />
            <Drawer.Content class="dr-content">
              <Drawer.Title class="dr-title">Notifications</Drawer.Title>
              <Drawer.Description class="dr-desc">
                Swipe down (or press Escape) to dismiss.
              </Drawer.Description>
              <Drawer.Close class="dr-button">Close</Drawer.Close>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function SideDrawer() {
  return (
    <Drawer.Root swipeDirection="right">
      <Drawer.Trigger class="dr-button">Open side drawer</Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Backdrop class="dr-backdrop" />
        <Drawer.Viewport class="dr-viewport dr-viewport-side">
          <Drawer.Popup class="dr-popup dr-popup-side">
            <Drawer.Content class="dr-content">
              <Drawer.Title class="dr-title">Settings</Drawer.Title>
              <Drawer.Description class="dr-desc">Swipe right to dismiss.</Drawer.Description>
              <Drawer.Close class="dr-button">Close</Drawer.Close>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function SnapPointsDrawer() {
  const snapPoints = ['160px', 0.6, 1];
  const [snapPoint, setSnapPoint] = createSignal<Drawer.Root.SnapPoint | null>(snapPoints[0]);
  return (
    <Drawer.Root
      snapPoints={snapPoints}
      snapPoint={snapPoint()}
      onSnapPointChange={(value) => setSnapPoint(value)}
    >
      <Drawer.Trigger class="dr-button">Open snap point drawer</Drawer.Trigger>
      <span class="dr-desc"> snap point: {String(snapPoint())}</span>
      <Drawer.Portal>
        <Drawer.Backdrop class="dr-backdrop" />
        <Drawer.Viewport class="dr-viewport">
          <Drawer.Popup class="dr-popup dr-popup-snap">
            <div class="dr-handle" />
            <Drawer.Content class="dr-content">
              <Drawer.Title class="dr-title">Snap points</Drawer.Title>
              <Drawer.Description class="dr-desc">
                Drag between 160px, 60% and full height.
              </Drawer.Description>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function IndentDrawer() {
  return (
    <Drawer.Provider>
      <Drawer.IndentBackground class="dr-indent-bg" />
      <Drawer.Indent class="dr-indent">
        <p class="dr-desc">This block scales back while the drawer is open.</p>
        <Drawer.Root>
          <Drawer.Trigger class="dr-button">Open with indent</Drawer.Trigger>
          <Drawer.Portal>
            <Drawer.Backdrop class="dr-backdrop" />
            <Drawer.Viewport class="dr-viewport">
              <Drawer.Popup class="dr-popup">
                <div class="dr-handle" />
                <Drawer.Content class="dr-content">
                  <Drawer.Title class="dr-title">Indented</Drawer.Title>
                  <Drawer.Close class="dr-button">Close</Drawer.Close>
                </Drawer.Content>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.Root>
      </Drawer.Indent>
    </Drawer.Provider>
  );
}

function SwipeAreaDrawer() {
  return (
    <Drawer.Root swipeDirection="left">
      <div class="dr-swipe-host">
        <Drawer.SwipeArea class="dr-swipe-area" />
        <span class="dr-desc">Drag right from the left edge of this box to open.</span>
      </div>
      <Drawer.Portal>
        <Drawer.Backdrop class="dr-backdrop" />
        <Drawer.Viewport class="dr-viewport dr-viewport-left">
          <Drawer.Popup class="dr-popup dr-popup-side dr-popup-left">
            <Drawer.Content class="dr-content">
              <Drawer.Title class="dr-title">Opened by swipe</Drawer.Title>
              <Drawer.Close class="dr-button">Close</Drawer.Close>
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

const demos: { title: string; render: () => JSX.Element }[] = [
  { title: 'Drawer (bottom)', render: BottomDrawer },
  { title: 'Drawer (side)', render: SideDrawer },
  { title: 'Drawer (snap points)', render: SnapPointsDrawer },
  { title: 'Drawer (Provider + Indent)', render: IndentDrawer },
  { title: 'Drawer (SwipeArea)', render: SwipeAreaDrawer },
];

export default demos;
