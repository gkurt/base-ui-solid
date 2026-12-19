// Port of packages/react/src/index.test.tsx
//
// Solid: this package has no subpath exports, so the subpaths are read from upstream's
// `packages/react/package.json` (listed below as of the README's upstream commit) and resolved to
// their mirrored modules under `src/`. Both cases otherwise check what upstream checks: every
// internals subpath resolves, and every component subpath's exports are also root exports, with
// upstream's jsdom-only gates.
import { describe, expect, it } from 'vitest';
import { isJSDOM } from './base-utils/testUtils';
import * as BaseUI from './index';

// Upstream `packages/react/package.json` `exports`, minus `.`, `./types` and `./utils`.
const COMPONENT_SUBPATHS = [
  'accordion',
  'alert-dialog',
  'autocomplete',
  'avatar',
  'button',
  'checkbox',
  'checkbox-group',
  'collapsible',
  'combobox',
  'csp-provider',
  'context-menu',
  'dialog',
  'direction-provider',
  'drawer',
  'field',
  'fieldset',
  'form',
  'input',
  'listbox',
  'menu',
  'menubar',
  'merge-props',
  'meter',
  'navigation-menu',
  'number-field',
  'otp-field',
  'password-field',
  'popover',
  'preview-card',
  'progress',
  'radio',
  'radio-group',
  'scroll-area',
  'select',
  'separator',
  'slider',
  'switch',
  'tabs',
  'toast',
  'toggle',
  'toggle-group',
  'toolbar',
  'tooltip',
  'unstable-use-media-query',
  'use-render',
];

const INTERNALS_SUBPATHS = [
  'composite',
  'constants',
  'createBaseUIEventDetails',
  'csp-context',
  'direction-context',
  'field-constants',
  'field-register-control',
  'field-root-context',
  'filter',
  'itemEquality',
  'form-context',
  'getDisabledMountTransitionStyles',
  'getStateAttributesProps',
  'labelable-provider',
  'noop',
  'reasons',
  'resolveRenderedId',
  'resolveValueLabel',
  'RequestQueue',
  'serializeValue',
  'stateAttributesMapping',
  'temporal',
  'temporal-adapter-date-fns',
  'TimeoutManager',
  'types',
  'use-button',
  'useBaseUiId',
  'useAnchorPositioning',
  'useAnimationsFinished',
  'useOpenChangeComplete',
  'usePressAndHold',
  'useRenderElement',
  'useValueChanged',
  'useTransitionStatus',
];

const modules = import.meta.glob<Record<string, unknown>>([
  './*/index.ts',
  './internals/*.ts',
  './internals/*.tsx',
  './internals/*/index.ts',
  '!./**/*.test.*',
]);

function findModule(base: string) {
  const loader =
    modules[`${base}/index.ts`] ?? modules[`${base}.ts`] ?? modules[`${base}.tsx`];
  expect(loader, `${base} has no module`).toBeDefined();
  return loader!();
}

describe('@base-ui/react', () => {
  it.skipIf(!isJSDOM)('should resolve internals and auxiliary exports', async () => {
    await Promise.all(
      INTERNALS_SUBPATHS.map(async (subpath) => {
        const module = await findModule(`./internals/${subpath}`);
        expect(module, `internals/${subpath} failed to resolve`).toBeDefined();
      }),
    );
  });

  it.skipIf(!isJSDOM)('should have the correct root exports', async () => {
    await Promise.all(
      COMPONENT_SUBPATHS.filter((subpath) => !subpath.startsWith('unstable-')).map(
        async (subpath) => {
          const module = await findModule(`./${subpath}`);

          Object.keys(module).forEach((exportKey) => {
            expect(
              (BaseUI as Record<string, unknown>)[exportKey],
              `${subpath} export ${exportKey}`,
            ).not.toBeUndefined();
          });
        },
      ),
    );
  });
});
