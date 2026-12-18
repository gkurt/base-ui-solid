import '@testing-library/jest-dom/vitest';
import { cleanup } from '@solidjs/testing-library';
import { afterEach } from 'vitest';

// vitest globals are off, so testing-library can't register its own auto-cleanup.
afterEach(cleanup);
