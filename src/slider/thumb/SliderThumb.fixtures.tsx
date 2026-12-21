// Solid-only: server-rendered components for SliderThumb.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Slider } from '..';

export function SingleThumbSlider(props: { thumbAlignment?: 'center' | 'edge' }) {
  return (
    <Slider.Root defaultValue={30} thumbAlignment={props.thumbAlignment} style={{ width: '100px' }}>
      <Slider.Value />
      <Slider.Control>
        <Slider.Track>
          <Slider.Indicator />
          <Slider.Thumb data-testid="thumb" />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}

export function RangeSlider(props: { thumbAlignment?: 'center' | 'edge' }) {
  return (
    <Slider.Root
      defaultValue={[30, 40]}
      thumbAlignment={props.thumbAlignment}
      style={{ width: '100px' }}
    >
      <Slider.Value />
      <Slider.Control>
        <Slider.Track>
          <Slider.Thumb index={0} data-testid="thumb" />
          <Slider.Thumb index={1} data-testid="thumb" />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}

// Options no other test formats with; see `mockRuntimeLocale`.
export function FormattedSlider() {
  return (
    <Slider.Root defaultValue={1000} max={2000} format={{ maximumFractionDigits: 1 }}>
      <Slider.Control>
        <Slider.Thumb />
      </Slider.Control>
    </Slider.Root>
  );
}
