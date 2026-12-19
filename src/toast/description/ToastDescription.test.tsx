// Port of packages/react/src/toast/description/ToastDescription.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from 'test-utils';
import { Toast } from '..';
import { describeConformance } from '../../../test/describeConformance';

const toast = {
  id: 'test',
  title: 'Toast title',
};

describe('<Toast.Description />', () => {
  describeConformance((props) => <Toast.Description {...props}>description</Toast.Description>, () => ({
    refInstanceof: window.HTMLParagraphElement,
    render(node) {
      return render(() => (
        <Toast.Provider>
          <Toast.Viewport>
            <Toast.Root toast={toast}>{node()}</Toast.Root>
          </Toast.Viewport>
        </Toast.Provider>
      ));
    },
  }));
});
