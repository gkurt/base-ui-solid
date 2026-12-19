// Port of test/regressions/fixtures.ts
//
// Solid: upstream also screenshots every public docs demo (`docs/src/app/(docs)/react/**`). This repo
// has no docs site; its demos are the playground's (`playground/demos/*.tsx`), where each module's
// default export is a list of `{ title, render }` demos. Each of those becomes one fixture, with the
// suite `playground-<module>` and the name taken from the demo title (the playground's own slug).
// As upstream renders docs demos without the docs page around them, a demo is rendered without the
// playground's `.stage` frame; main.tsx loads the playground's stylesheet in place of the docs CSS.
// Upstream's rule that keeps only the `index.js` entry
// of demos in component subdirectories has no counterpart (playground demos are single modules).
import type { Component } from 'solid-js';
import type { JSX } from '@solidjs/web';

export interface Fixture {
  Component: Component<any>;
  name: string;
  path: string;
  suite: string;
  isTailwind: boolean;
}

// Get all the fixtures specifically written for preventing visual regressions.
const globbedRegressionFixtures = import.meta.glob<{ default: Component<any> }>(
  './fixtures/**/*.tsx',
  { eager: true },
);

const regressionFixtures: Fixture[] = [];

for (const path in globbedRegressionFixtures) {
  const [suite, name] = path
    .replace(/\\/g, '/')
    .replace('./', '')
    .replace(/\.\w+$/, '')
    .split('/');

  regressionFixtures.push({
    path,
    suite: `regression-${suite}`,
    name,
    Component: globbedRegressionFixtures[path].default,
    isTailwind: false,
  });
}

const blacklist: (string | RegExp)[] = [];

const unusedBlacklistPatterns = new Set(blacklist);

function excludeDemoFixture(suite: string, name: string) {
  const blacklisted = blacklist.some((pattern) => {
    if (typeof pattern === 'string') {
      if (pattern === suite) {
        unusedBlacklistPatterns.delete(pattern);

        return true;
      }
      if (pattern === `${suite}/${name}.png`) {
        unusedBlacklistPatterns.delete(pattern);

        return true;
      }

      return false;
    }

    if (pattern.test(suite)) {
      unusedBlacklistPatterns.delete(pattern);
      return true;
    }
    return false;
  });

  return blacklisted;
}

interface PlaygroundDemo {
  title: string;
  render: () => JSX.Element;
}

// Also use all playground demos to avoid code duplication.
const globbedDemos = import.meta.glob<{ default?: PlaygroundDemo[] }>(
  '../../playground/demos/*.tsx',
  { eager: true },
);

const demoFixtures: Fixture[] = [];

function slug(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

for (const path in globbedDemos) {
  const suite = `playground-${path.split('/').pop()!.replace(/\.\w+$/, '')}`;

  for (const demo of globbedDemos[path].default ?? []) {
    const name = slug(demo.title);
    if (!excludeDemoFixture(suite, name)) {
      demoFixtures.push({
        path,
        suite,
        name,
        Component: () => demo.render(),
        isTailwind: false,
      });
    }
  }
}

if (unusedBlacklistPatterns.size > 0) {
  console.warn(
    `The following patterns are unused:\n\n${Array.from(unusedBlacklistPatterns)
      .map((pattern) => `- ${pattern}`)
      .join('\n')}`,
  );
}

export const fixtures: Fixture[] = regressionFixtures.concat(demoFixtures);
