// Port of packages/utils/src/error.ts (verbatim)
import { createLogOnce } from './createLogOnce';

export const error = createLogOnce('error', 'Base UI');

export { reset } from './createLogOnce';
