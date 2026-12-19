// Port of packages/react/src/combobox/collection/GroupCollectionContext.tsx
// Solid: the context holds an accessor of the group's items, which can change after setup.
import { createContext, type Accessor } from 'solid-js';

export const GroupCollectionContext = createContext<Accessor<readonly any[] | undefined> | null>(
  null,
);
