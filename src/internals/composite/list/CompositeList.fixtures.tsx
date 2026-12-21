// Solid-only: server-rendered components for CompositeList.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts). `elementsRef` is the client module's object, which the test reads.
import { CompositeList } from './CompositeList';
import { useCompositeListItem } from './useCompositeListItem';

export const elementsRef = {
  current: [] as Array<HTMLElement | null>,
};

function Item(props: { label: string }) {
  const { ref, index } = useCompositeListItem();
  return <div ref={ref} data-testid={props.label} data-index={index()} />;
}

export function HydratedList() {
  return (
    <CompositeList elementsRef={elementsRef}>
      <Item label="a" />
      <Item label="b" />
    </CompositeList>
  );
}
