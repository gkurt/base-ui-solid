// Port of packages/react/test/describeGregorianAdapter/testLocalization.ts
// Test-only change: vitest globals are imported (this repo doesn't enable them).
import { expect, it } from 'vitest';
import type { DescribeGregorianAdapterTestSuite } from './describeGregorianAdapter.types';

export const testLocalization: DescribeGregorianAdapterTestSuite = ({ adapter }) => {
  it('Method: getCurrentLocaleCode', () => {
    // TODO: When adding the moment adapter
    // if (adapter.lib === 'moment') {
    //   moment.locale('en');
    // }

    // Returns the default locale
    expect(adapter.getCurrentLocaleCode()).toMatch(/en/);
  });
};
