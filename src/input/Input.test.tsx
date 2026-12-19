// Port of packages/react/src/input/Input.test.tsx (rewritten for Solid rendering)
// A few direct checks stay alongside `describeConformance`.
import { describe, expect, it } from 'vitest';
import { render, screen } from 'test-utils';
import { Input } from '.';
import { fieldControlConformanceTests } from '../../test/fieldControlConformanceTests';
import { describeConformance } from '../../test/describeConformance';

describe('<Input />', () => {
  describeConformance((props) => <Input {...props} />, () => ({
    refInstanceof: window.HTMLInputElement,
    render,
  }));

  describe('conformance', () => {
    it('renders an input element', () => {
      render(() => <Input data-testid="input" />);
      expect(screen.getByTestId('input').tagName).toBe('INPUT');
    });

    it('forwards the ref', () => {
      let element: HTMLInputElement | undefined;
      render(() => <Input ref={(el: HTMLInputElement) => (element = el)} data-testid="input" />);
      expect(element).toBe(screen.getByTestId('input'));
    });

    it('accepts a class callback with the state', () => {
      render(() => (
        <Input disabled class={(state) => (state.disabled ? 'disabled' : 'enabled')} data-testid="input" />
      ));
      expect(screen.getByTestId('input')).toHaveClass('disabled');
    });

    it('replaces the element with a render function', () => {
      render(() => <Input render={(props) => <input {...props} data-custom="" />} data-testid="input" />);
      expect(screen.getByTestId('input')).toHaveAttribute('data-custom');
    });
  });

  fieldControlConformanceTests({ createComponent: (props) => <Input {...props} /> });
});
