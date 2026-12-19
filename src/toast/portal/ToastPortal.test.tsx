// Port of packages/react/src/toast/portal/ToastPortal.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<Toast.Portal />', () => {
  describeConformance((props) => <Toast.Portal {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(node);
    },
  }));
});
