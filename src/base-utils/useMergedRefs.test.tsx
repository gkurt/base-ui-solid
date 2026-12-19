// Port of packages/utils/src/useMergedRefs.test.tsx
// Solid: refs are callbacks or `{ current }` objects; React state refs become signal setters.
// Dropped: 'does nothing if none of the forked branches requires a ref' (`getReactElementRef` and
// `React.cloneElement`, React-only); 'changing refs' ('handles changing from no ref to some ref',
// 'cleans up detached refs': a Solid component body runs once, so the refs passed to the hook are
// fixed at setup and a ref prop cannot change in place). 'calls clean up function if it exists'
// keeps its attach half: Solid never calls a ref on unmount (see PORTING.md, "Solid refs are never
// called with `null`"), so the detach assertions after `unmount()` have no counterpart.
import { expect, vi, describe, it, test } from 'vitest';
import { render, screen } from 'test-utils';
import { signal } from './signal';
import { useMergedRefs } from './useMergedRefs';

describe('useMergedRefs', () => {
  it('returns a single ref-setter function that forks the ref to its inputs', () => {
    interface TestComponentProps {
      innerRef: { current: HTMLDivElement | null };
    }

    function Component(props: TestComponentProps) {
      const [ownRefCurrent, ownRef] = signal<HTMLDivElement | null>(null);

      const handleRef = useMergedRefs<HTMLDivElement>(props.innerRef, (el) => {
        ownRef(() => el);
      });

      return <div ref={handleRef!}>{ownRefCurrent() ? 'has a ref' : 'has no ref'}</div>;
    }

    const outerRef = { current: null as HTMLDivElement | null };
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(() => <Component innerRef={outerRef} />);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    expect(outerRef.current!.textContent).toBe('has a ref');
  });

  it('forks if only one of the branches requires a ref', () => {
    function Component(props: { ref?: (el: HTMLDivElement) => void }) {
      const [hasRef, setHasRef] = signal(false);
      const handleOwnRef = () => {
        setHasRef(true);
      };
      const handleRef = useMergedRefs<HTMLDivElement>(handleOwnRef, props.ref);

      return (
        <div ref={handleRef!} data-testid="hasRef">
          {String(hasRef())}
        </div>
      );
    }

    render(() => <Component />);

    expect(screen.getByTestId('hasRef')).toHaveTextContent('true');
  });

  test('calls clean up function if it exists', () => {
    const cleanUp = vi.fn();
    const setup = vi.fn();
    const setup2 = vi.fn();
    const nullHandler = vi.fn();

    function onRefChangeWithCleanup(ref: HTMLDivElement | null) {
      if (ref) {
        setup(ref.id);
      } else {
        nullHandler();
      }
      return cleanUp;
    }

    function onRefChangeWithoutCleanup(ref: HTMLDivElement | null) {
      if (ref) {
        setup2(ref.id);
      } else {
        nullHandler();
      }
    }

    function App() {
      const ref = useMergedRefs<HTMLDivElement>(onRefChangeWithCleanup, onRefChangeWithoutCleanup);
      return <div id="test" ref={ref!} />;
    }

    render(() => <App />);

    expect(setup.mock.calls[0][0]).toBe('test');
    expect(setup.mock.calls.length).toBe(1);
    expect(cleanUp.mock.calls.length).toBe(0);

    expect(setup2.mock.calls[0][0]).toBe('test');
    expect(setup2.mock.calls.length).toBe(1);
    expect(nullHandler.mock.calls.length).toBe(0);
  });
});
