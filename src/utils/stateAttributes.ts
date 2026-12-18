export type StateAttributesMapping<State> = {
  [K in keyof State]?: (value: State[K], state: State) => Record<string, string | undefined> | null;
};

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Turns a state object into `data-*` attributes: `true` → `data-key=""`, strings/numbers → value. */
export function getStateAttributes<State extends Record<string, any>>(
  state: State,
  mapping?: StateAttributesMapping<State>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(state)) {
    const value = state[key];
    const map = mapping?.[key as keyof State];
    if (map) {
      const mapped = map(value, state);
      if (mapped) for (const [k, v] of Object.entries(mapped)) if (v !== undefined) out[k] = v;
      continue;
    }
    if (value === true) out[`data-${kebab(key)}`] = '';
    else if (typeof value === 'string' || typeof value === 'number') out[`data-${kebab(key)}`] = String(value);
  }
  return out;
}
