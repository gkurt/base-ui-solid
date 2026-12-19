// Port of packages/react/src/internals/useRenderElement.spec.tsx
// Solid: `React.ReactElement` becomes `JSX.Element`.
import type { JSX } from '@solidjs/web';
import { expectType } from '../base-utils/testUtils';
import { useRenderElement } from './useRenderElement';

const element1 = useRenderElement('div', {}, {});

expectType<JSX.Element, typeof element1>(element1);

const element2 = useRenderElement(
  'div',
  {},
  {
    enabled: true,
  },
);

expectType<JSX.Element, typeof element2>(element2);

const element3 = useRenderElement(
  'div',
  {},
  {
    enabled: false,
  },
);

expectType<null, typeof element3>(element3);

const element4 = useRenderElement(
  'div',
  {},
  {
    enabled: Math.random() > 0.5,
  },
);

expectType<JSX.Element | null, typeof element4>(element4);
