// Deterministic data shared by the React and Solid benchmark apps, so both render the same thing.

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['Ada', 'Grace', 'Alan', 'Linus', 'Barbara', 'Ken', 'Margaret', 'Dennis', 'Radia', 'Edsger', 'Frances', 'Donald', 'Hedy', 'John', 'Katherine', 'Tim'];
const LAST = ['Lovelace', 'Hopper', 'Turing', 'Torvalds', 'Liskov', 'Thompson', 'Hamilton', 'Ritchie', 'Perlman', 'Dijkstra', 'Allen', 'Knuth', 'Lamarr', 'McCarthy', 'Johnson', 'Berners-Lee'];
const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', 'mike', 'november', 'oscar', 'papa', 'quebec', 'romeo', 'sierra', 'tango', 'uniform', 'victor', 'whiskey', 'xray', 'yankee', 'zulu'];

export const ROLES = ['Owner', 'Admin', 'Editor', 'Viewer', 'Billing', 'Guest'];
export const STATUSES = ['online', 'away', 'offline'] as const;

export interface Row {
  id: number;
  name: string;
  email: string;
  role: string;
  active: boolean;
  selected: boolean;
  quota: number;
  usage: number;
  status: (typeof STATUSES)[number];
}

export function makeRows(count: number, seed = 1): Row[] {
  const rand = mulberry32(seed);
  const rows: Row[] = [];
  for (let i = 0; i < count; i += 1) {
    const first = FIRST[Math.floor(rand() * FIRST.length)];
    const last = LAST[Math.floor(rand() * LAST.length)];
    rows.push({
      id: i,
      name: `${first} ${last}`,
      email: `${first}.${last}${i}@example.com`.toLowerCase(),
      role: ROLES[Math.floor(rand() * ROLES.length)],
      active: rand() > 0.3,
      selected: false,
      quota: Math.floor(rand() * 100) * 10,
      usage: Math.floor(rand() * 100),
      status: STATUSES[Math.floor(rand() * STATUSES.length)],
    });
  }
  return rows;
}

/** `count` unique labels such as "Delta Romeo 0042", for the Combobox scenario. */
export function makeItems(count: number, seed = 2): string[] {
  const rand = mulberry32(seed);
  const items: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = WORDS[Math.floor(rand() * WORDS.length)];
    const b = WORDS[Math.floor(rand() * WORDS.length)];
    items.push(`${a[0].toUpperCase()}${a.slice(1)} ${b[0].toUpperCase()}${b.slice(1)} ${String(i).padStart(4, '0')}`);
  }
  return items;
}

export interface SectionValues {
  name: string;
  quantity: number | null;
  plan: string;
  features: string[];
  notify: boolean;
  level: number;
}

export const PLANS = ['free', 'pro', 'team'];
export const FEATURES = ['sso', 'audit', 'api'];

export function makeSections(count: number): SectionValues[] {
  return Array.from({ length: count }, (_, i) => ({
    // Odd sections start empty so submitting the form shows errors there.
    name: i % 2 === 0 ? `Project ${i + 1}` : '',
    quantity: i,
    plan: PLANS[i % PLANS.length],
    features: i % 2 === 0 ? ['sso'] : [],
    notify: i % 3 === 0,
    level: (i * 7) % 100,
  }));
}

export const DIALOG_PREFS = Array.from({ length: 40 }, (_, i) => `Notify me about ${WORDS[i % WORDS.length]} events (${i + 1})`);
export const MENU_ITEMS = Array.from({ length: 12 }, (_, i) => `Command ${WORDS[i]}`);
export const ACCORDION_ITEMS = Array.from({ length: 30 }, (_, i) => ({ value: `item-${i}`, title: `Question ${i + 1}: what about ${WORDS[i % WORDS.length]}?` }));
