// Port of packages/react/src/toolbar/link/ToolbarLink.spec.tsx
// Solid: `JSX.IntrinsicElements['a']['href']` is typed by Solid's JSX as
// `string | SerializableAttributeValue | RemoveAttribute` instead of `string | undefined`.
import { expectType } from '../../base-utils/testUtils';
import type { JSX } from '@solidjs/web';
import { Toolbar } from '..';

// `Toolbar.Link` exposes the native `<a>` props in its `render` callback.
<Toolbar.Link
  render={(props) => {
    expectType<JSX.IntrinsicElements['a']['href'], typeof props.href>(props.href);
    return <a {...props} />;
  }}
/>;
