// Port of packages/react/src/preview-card/arrow/PreviewCardArrow.test.tsx
//
// Solid: rewritten against `test-utils`.
import { describe } from 'vitest';
import { render } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';

describe('<PreviewCard.Arrow />', () => {
  describeConformance((props) => <PreviewCard.Arrow {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => (
        <PreviewCard.Root open>
          <PreviewCard.Portal>
            <PreviewCard.Positioner>
              <PreviewCard.Popup>{node()}</PreviewCard.Popup>
            </PreviewCard.Positioner>
          </PreviewCard.Portal>
        </PreviewCard.Root>
      ));
    },
  }));

});
