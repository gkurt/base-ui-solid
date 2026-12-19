// Port of packages/react/src/preview-card/portal/PreviewCardPortal.test.tsx
//
// Solid: rewritten against `test-utils`. `portalConformanceTests` runs from `test/` (its header
// lists what it drops).
import { describe } from 'vitest';
import { render } from 'test-utils';
import { PreviewCard } from '..';
import { describeConformance } from '../../../test/describeConformance';
import { portalConformanceTests } from '../../../test/portalConformanceTests';

describe('<PreviewCard.Portal />', () => {
  describeConformance((props) => <PreviewCard.Portal keepMounted {...props} />, () => ({
    refInstanceof: window.HTMLDivElement,
    render(node) {
      return render(() => <PreviewCard.Root open>{node()}</PreviewCard.Root>);
    },
  }));

  portalConformanceTests({
    render,
    createComponent: (props) => (
      <PreviewCard.Root open>
        <PreviewCard.Portal {...props.portal}>
          <PreviewCard.Positioner>
            <PreviewCard.Popup data-testid="popup">{props.children}</PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      </PreviewCard.Root>
    ),
  });


});
