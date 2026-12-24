export interface Upgrades {
  fuelEfficiency: number; // 0 to 5
  maxHealth: number;      // 0 to 5
  skin: string;           // Hex color string (hull)
  accentColor: string;    // Hex color string (accent)
}

export type CrestIconId =
  | 'scout' | 'compass' | 'orbit' | 'zap' | 'flame' | 'mountain' | 'radar' | 'shield'
  | 'rocket' | 'plane' | 'navigation' | 'telescope' | 'star' | 'moon' | 'sun' | 'globe'
  | 'hexagon' | 'diamond' | 'crosshair' | 'wind' | 'sparkles' | 'anchor' | 'satellite' | 'layers';

export interface PilotCrestData {
  icon: CrestIconId;
  bg: string;
  fg: string;
  ring: string;
}

export interface UserData {
  username: string;
  totalPoints: number;
  upgrades: Upgrades;
  crest?: PilotCrestData;
  hangarVisited?: boolean;
}

export const CREST_ICONS: CrestIconId[] = [
  'scout', 'compass', 'orbit', 'zap', 'flame', 'mountain', 'radar', 'shield',
  'rocket', 'plane', 'navigation', 'telescope', 'star', 'moon', 'sun', 'globe',
  'hexagon', 'diamond', 'crosshair', 'wind', 'sparkles', 'anchor', 'satellite', 'layers',
];
export const CREST_PALETTES: { bg: string; fg: string; ring: string }[] = [
  { bg: '#162c40', fg: '#7cc8f0', ring: '#4f96bf' },
  { bg: '#2f1c1e', fg: '#f08a7c', ring: '#c25447' },
  { bg: '#1a2e25', fg: '#86d6b0', ring: '#4ea37c' },
  { bg: '#2e2515', fg: '#f0c869', ring: '#c49635' },
  { bg: '#221f38', fg: '#a9a2f5', ring: '#736bc9' },
  { bg: '#1f2933', fg: '#d4e2ee', ring: '#7c93a6' },
  { bg: '#2d1f2d', fg: '#e59bd8', ring: '#b064a3' },
  { bg: '#142c2f', fg: '#73dce0', ring: '#3ea3a8' },
  { bg: '#302218', fg: '#eba06c', ring: '#bd6f3c' },
  { bg: '#1e2818', fg: '#b5d97c', ring: '#7ca345' },
  { bg: '#281d18', fg: '#e8c4a0', ring: '#b38b66' },
  { bg: '#151e2b', fg: '#9ec5ff', ring: '#5c8ad1' },
  { bg: '#2c1722', fg: '#f28bb2', ring: '#c4527e' },
  { bg: '#172924', fg: '#6be3c8', ring: '#3aa892' },
  { bg: '#292214', fg: '#f5dc7f', ring: '#c7aa40' },
  { bg: '#1b1d30', fg: '#8eb2f5', ring: '#5276bf' },
  { bg: '#291a16', fg: '#eb7d5c', ring: '#bd5033' },
  { bg: '#1c292b', fg: '#b8e0d2', ring: '#6ea897' },
  { bg: '#2a1d2e', fg: '#c8a2f2', ring: '#9267bd' },
  { bg: '#222428', fg: '#f0b884', ring: '#ba7e48' },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function generatePilotCrest(callsign: string): PilotCrestData {
  const h = hashSeed(callsign.toLowerCase());
  const palette = CREST_PALETTES[h % CREST_PALETTES.length];
  const icon = CREST_ICONS[(h >>> 4) % CREST_ICONS.length];
  return { icon, ...palette };
}

function validCrest(raw: unknown, username: string): PilotCrestData {
  if (raw && typeof raw === 'object') {
    const c = raw as Partial<PilotCrestData>;
    const icon = CREST_ICONS.includes(c.icon as CrestIconId) ? (c.icon as CrestIconId) : generatePilotCrest(username).icon;
    const bg = color(c.bg, CREST_PALETTES[0].bg);
    const fg = color(c.fg, CREST_PALETTES[0].fg);
    const ring = color(c.ring, CREST_PALETTES[0].ring);
    return { icon, bg, fg, ring };
  }
  return generatePilotCrest(username);
}

const STORAGE_KEY = 'flight_sim_users';
const CURRENT_USER_KEY = 'flight_sim_current_user';
const INVERT_WS_PITCH_KEY = 'flight_sim_invert_ws_pitch';
const SEAL_KEY = 'VR-S01::7f3c91a4e2b8::voidrunner';
const memory: Record<string, string> = Object.create(null);

function signPayload(encoded: string): string {
  const text = `v1:${SEAL_KEY}:${encoded}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function encodePayload(json: string): string {
  const bytes = new TextEncoder().encode(json);
  const key = new TextEncoder().encode(SEAL_KEY);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ key[i % key.length] ^ (i * 31 & 0xff);
  let bin = '';
  for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
  return btoa(bin);
}

function decodePayload(encoded: string): string | null {
  try {
    const bin = atob(encoded);
    const key = new TextEncoder().encode(SEAL_KEY);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) ^ key[i % key.length] ^ (i * 31 & 0xff);
    return new TextDecoder().decode(out);
  } catch {
    return null;
  }
}

function sealUsers(json: string): string {
  const d = encodePayload(json);
  return JSON.stringify({ v: 1, d, s: signPayload(d) });
}

function unsealUsers(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (parsed.v !== 1 || typeof parsed.d !== 'string' || typeof parsed.s !== 'string') return null;
    if (signPayload(parsed.d) !== parsed.s) return null;
    return decodePayload(parsed.d);
  } catch {
    return null;
  }
}
function read(key: string): string | null {
  try { return localStorage.getItem(key) ?? memory[key] ?? null; } catch { return memory[key] ?? null; }
}
function write(key: string, value: string) {
  memory[key] = value;
  try { localStorage.setItem(key, value); } catch { /* Session remains usable when storage is unavailable. */ }
}
const level = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(5, Math.floor(value))) : 0;
const color = (value: unknown, fallback: string) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

export const PersistenceService = {
  getUsers: (): Record<string, UserData> => {
    const data = read(STORAGE_KEY);
    const users: Record<string, UserData> = Object.create(null);
    if (!data) return users;
    const decoded = unsealUsers(data);
    if (!decoded) return users;
    try {
      const parsed = JSON.parse(decoded);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return users;
      for (const [name, raw] of Object.entries(parsed)) {
        if (!raw || typeof raw !== 'object') continue;
        const user = raw as Partial<UserData>;
        users[name] = {
          username: name,
          totalPoints: typeof user.totalPoints === 'number' && Number.isFinite(user.totalPoints) ? Math.max(0, Math.floor(user.totalPoints)) : 0,
          upgrades: { fuelEfficiency: level(user.upgrades?.fuelEfficiency), maxHealth: level(user.upgrades?.maxHealth), skin: color(user.upgrades?.skin, '#dce4ec'), accentColor: color(user.upgrades?.accentColor, '#e07a3d') },
          crest: validCrest(user.crest, name),
          hangarVisited: typeof user.hangarVisited === 'boolean' ? user.hangarVisited : true,
        };
      }
    } catch { return users; }
    return users;
  },

  saveUser: (user: UserData) => {
    const users = PersistenceService.getUsers();
    user.totalPoints = Math.floor(user.totalPoints);
    users[user.username] = user;
    write(STORAGE_KEY, sealUsers(JSON.stringify(users)));
  },

  getCurrentUser: (): UserData | null => {
    const username = read(CURRENT_USER_KEY);
    if (!username) return null;
    const users = PersistenceService.getUsers();
    return users[username] || null;
  },

  setCurrentUser: (username: string | null) => {
    if (username) {
      write(CURRENT_USER_KEY, username);
    } else {
      write(CURRENT_USER_KEY, '');
    }
  },

  exists: (username: string): boolean => {
    const users = PersistenceService.getUsers();
    return Object.prototype.hasOwnProperty.call(users, username);
  },

  login: (username: string): UserData => {
    const users = PersistenceService.getUsers();
    if (users[username]) {
      if (!users[username].crest) {
        users[username].crest = generatePilotCrest(username);
        PersistenceService.saveUser(users[username]);
      }
      PersistenceService.setCurrentUser(username);
      return users[username];
    } else {
      // Create new user with a persistent deterministic coat of arms.
      const newUser: UserData = {
        username,
        totalPoints: 0,
        crest: generatePilotCrest(username),
        hangarVisited: false,
        upgrades: {
          fuelEfficiency: 0,
          maxHealth: 0,
          skin: '#dce4ec',
          accentColor: '#e07a3d',
        }
      };
      PersistenceService.saveUser(newUser);
      PersistenceService.setCurrentUser(username);
      return newUser;
    }
  },

  logout: () => {
    PersistenceService.setCurrentUser(null);
  },

  getInvertWSPitch: (): boolean => read(INVERT_WS_PITCH_KEY) === '1',

  setInvertWSPitch: (enabled: boolean): void => write(INVERT_WS_PITCH_KEY, enabled ? '1' : '0')
};
