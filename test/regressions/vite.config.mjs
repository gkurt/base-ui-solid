// Port of test/regressions/vite.config.mjs
import * as path from 'path';
import { defineConfig, mergeConfig } from 'vite';
import sharedConfig from '../vite.shared.config.mjs';

export default mergeConfig(
  sharedConfig,
  defineConfig({
    root: path.join(process.cwd(), 'test/regressions'),
  }),
);
