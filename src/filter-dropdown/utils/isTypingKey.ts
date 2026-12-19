// Port of packages/react/src/filter-dropdown/utils/isTypingKey.ts
// Solid: native keyboard events.

/** Whether a key types a character, which belongs in the filter input. */
export function isTypingKey(event: KeyboardEvent) {
  return (
    event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey
  );
}
