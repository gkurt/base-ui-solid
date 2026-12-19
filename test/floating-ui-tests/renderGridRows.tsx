// Port of packages/react/test/floating-ui-tests/renderGridRows.tsx
// Solid: `React.Children.toArray` becomes the resolved children array (`children(...).toArray()`),
// which the caller passes in.
import { For } from 'solid-js';
import type { JSX } from '@solidjs/web';

export const GRID_COLUMN_COUNT = 2;

export function renderGridRows(items: JSX.Element[], grid?: boolean): JSX.Element {
  if (!grid) {
    return items;
  }

  return (
    <For
      each={Array.from({ length: Math.ceil(items.length / GRID_COLUMN_COUNT) }, (_row, rowIndex) =>
        items.slice(rowIndex * GRID_COLUMN_COUNT, rowIndex * GRID_COLUMN_COUNT + GRID_COLUMN_COUNT),
      )}
    >
      {(row) => (
        <div role="row" style={{ display: 'contents' }}>
          {row}
        </div>
      )}
    </For>
  );
}
