# Changelog

Versions follow semver. While the version is 0.x, a minor bump (0.1 → 0.2) may break the API; patches don't.

## 0.1.0 (unreleased)

First release: a SolidJS 2.0 port of Base UI (`@base-ui/react`) at upstream commit `892b0a5` (2026-12-21).

- Every component in upstream's `packages/react/src`, with the same parts, props, state, data attributes, ARIA and keyboard behaviour. See the README for the components and the API differences from `@base-ui/react`.
- One subpath per component plus the root entry. Ships JSX source for the Solid compiler (`solid` condition), a precompiled ES build and type declarations.
- Client-only: no SSR or hydration.
