// Port of packages/react/src/internals/resolveValueLabel.tsx
// Solid: `React.ReactNode` becomes `JSX.Element`. A label taken from `items` or a value object is
// returned as a copy (`cloneRenderedNodes`): the same label is usually also rendered in the
// matching item, and a DOM node can only be in one place.
import type { JSX } from '@solidjs/web';
import { cloneRenderedNodes } from './cloneRenderedNodes';
import { serializeValue } from './serializeValue';

type ItemRecord = Record<string, JSX.Element>;
type ItemArray = ReadonlyArray<LabeledItem> | ReadonlyArray<Group<any>>;
type ItemsInput = ItemRecord | ItemArray | undefined;

interface LabeledItem {
  value: any;
  label: JSX.Element;
}

export interface Group<Item = any> {
  [key: string]: unknown;
  items: ReadonlyArray<Item>;
}

function isGroup(item: any): item is Group<any> {
  return typeof item === 'object' && item != null && Array.isArray(item.items);
}

export function isGroupedItems(
  items: ReadonlyArray<any | Group<any>> | undefined,
): items is ReadonlyArray<Group<any>> {
  // A group must carry an actual `items` array: key presence alone would misclassify an item
  // with an unrelated or optional `items` field.
  return isGroup(items?.[0]);
}

export function flattenLeafItems<Item>(
  items: readonly Item[] | readonly Group<Item>[],
): readonly Item[] {
  return isGroupedItems(items)
    ? (items as readonly Group<Item>[]).flatMap((group) => group.items)
    : (items as readonly Item[]);
}

function someLabeledItem(items: ItemArray, predicate: (item: LabeledItem) => boolean): boolean {
  return isGroupedItems(items)
    ? items.some((group) => group.items.some(predicate))
    : items.some(predicate);
}

/**
 * Checks if the items array contains an item with a null value that has a non-null label.
 */
export function hasNullItemLabel(items: ItemsInput): boolean {
  if (!Array.isArray(items)) {
    return items != null && 'null' in items;
  }

  return someLabeledItem(items, (item) => item != null && item.value == null && item.label != null);
}

export function stringifyAsLabel(item: any, itemToStringLabel?: (item: any) => string) {
  if (itemToStringLabel && item != null) {
    return itemToStringLabel(item) ?? '';
  }
  if (item && typeof item === 'object') {
    if ('label' in item && item.label != null) {
      return String(item.label);
    }
    if ('value' in item) {
      return String(item.value);
    }
  }
  return serializeValue(item);
}

export function stringifyAsValue(item: any, itemToStringValue?: (item: any) => string) {
  if (itemToStringValue && item != null) {
    return itemToStringValue(item) ?? '';
  }
  if (item && typeof item === 'object' && 'value' in item && 'label' in item) {
    return serializeValue(item.value);
  }
  return serializeValue(item);
}

export function resolveSelectedLabel(
  value: any,
  items: ItemsInput,
  itemToStringLabel?: (item: any) => string,
): JSX.Element {
  if (itemToStringLabel && value != null) {
    return itemToStringLabel(value);
  }

  // Custom object with explicit label takes precedence
  const isObjectValue = value != null && typeof value === 'object';
  if (isObjectValue && 'label' in value && value.label != null) {
    return cloneRenderedNodes(value.label);
  }

  let label: JSX.Element;
  if (Array.isArray(items)) {
    if (!isObjectValue || 'value' in value) {
      const itemValue = isObjectValue ? value.value : value;
      someLabeledItem(items, (item) => {
        if (item != null && item.value === itemValue) {
          label = item.label;
          return true;
        }
        return false;
      });
    }
  } else if (items && Object.hasOwn(items, value)) {
    label = (items as ItemRecord)[value];
  }

  return label != null ? cloneRenderedNodes(label) : stringifyAsLabel(value);
}

export function resolveMultipleLabels(
  values: any[],
  items: ItemsInput,
  itemToStringLabel?: (item: any) => string,
): JSX.Element {
  const labels: JSX.Element[] = [];
  values.forEach((value, index) => {
    if (index > 0) {
      labels.push(', ');
    }
    // Solid: an array of nodes needs no keyed `React.Fragment` wrapper.
    labels.push(resolveSelectedLabel(value, items, itemToStringLabel));
  });
  return labels;
}
