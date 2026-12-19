// Port of packages/react/src/avatar/Avatar.spec.tsx
// Solid: native `<img>` attributes use their HTML names (`crossorigin`, `referrerpolicy`,
// `srcset`); `render` is a function. Solid's JSX types `src`/`alt` as `string | RemoveAttribute`
// (`undefined | false`) instead of `string | undefined`.
import { expectType } from '../base-utils/testUtils';
import { Avatar } from '.';
import type { ImageLoadingStatus } from '.';

// `Avatar.Image` accepts and forwards the native responsive/loading `<img>` props.
<Avatar.Root
  render={(props, state) => {
    expectType<ImageLoadingStatus, typeof state.imageLoadingStatus>(state.imageLoadingStatus);
    return <span {...props} />;
  }}
>
  <Avatar.Image
    crossorigin="anonymous"
    keepMounted
    referrerpolicy="no-referrer"
    sizes="48px"
    srcset="avatar.png 1x, avatar@2x.png 2x"
    onLoadingStatusChange={(status) => {
      expectType<ImageLoadingStatus, typeof status>(status);
    }}
    render={(props, state) => {
      expectType<string | false | undefined, typeof props.src>(props.src);
      expectType<string | false | undefined, typeof props.alt>(props.alt);
      expectType<ImageLoadingStatus, typeof state.imageLoadingStatus>(state.imageLoadingStatus);
      return <img alt="" {...props} />;
    }}
  />
  <Avatar.Fallback
    delay={100}
    render={(props, state) => {
      expectType<ImageLoadingStatus, typeof state.imageLoadingStatus>(state.imageLoadingStatus);
      return <span {...props} />;
    }}
  />
</Avatar.Root>;
