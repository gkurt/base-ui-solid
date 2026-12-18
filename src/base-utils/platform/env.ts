// Port of packages/utils/src/platform/env.ts (verbatim)
import { lowerUserAgent } from './shared';

/** Running in jsdom or HappyDOM (used by unit tests). */
export const jsdom = /jsdom|happydom/.test(lowerUserAgent);
