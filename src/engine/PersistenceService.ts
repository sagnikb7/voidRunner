export interface Upgrades {
  fuelEfficiency: number; // 0 to 5
  maxHealth: number;      // 0 to 5
  skin: string;           // Hex color string (hull)
  accentColor: string;    // Hex color string (accent)
}

export interface UserData {
  username: string;
  totalPoints: number;
  upgrades: Upgrades;
}

const STORAGE_KEY = 'flight_sim_users';
const CURRENT_USER_KEY = 'flight_sim_current_user';
const memory: Record<string, string> = Object.create(null);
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
    try {
      const parsed = data ? JSON.parse(data) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return users;
      for (const [name, raw] of Object.entries(parsed)) {
        if (!raw || typeof raw !== 'object') continue;
        const user = raw as Partial<UserData>;
        users[name] = {
          username: name,
          totalPoints: typeof user.totalPoints === 'number' && Number.isFinite(user.totalPoints) ? Math.max(0, Math.floor(user.totalPoints)) : 0,
          upgrades: { fuelEfficiency: level(user.upgrades?.fuelEfficiency), maxHealth: level(user.upgrades?.maxHealth), skin: color(user.upgrades?.skin, '#c3ced8'), accentColor: color(user.upgrades?.accentColor, '#d79a64') },
        };
      }
    } catch { if (data) write(`${STORAGE_KEY}_recovery`, data); }
    return users;
  },

  saveUser: (user: UserData) => {
    const users = PersistenceService.getUsers();
    user.totalPoints = Math.floor(user.totalPoints);
    users[user.username] = user;
    write(STORAGE_KEY, JSON.stringify(users));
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

  login: (username: string): UserData => {
    const users = PersistenceService.getUsers();
    if (users[username]) {
      PersistenceService.setCurrentUser(username);
      return users[username];
    } else {
      // Create new user if not exists
      const newUser: UserData = {
        username,
        totalPoints: 0,
        upgrades: {
          fuelEfficiency: 0,
          maxHealth: 0,
          skin: '#c3ced8',
          accentColor: '#d79a64'
        }
      };
      PersistenceService.saveUser(newUser);
      PersistenceService.setCurrentUser(username);
      return newUser;
    }
  },

  logout: () => {
    PersistenceService.setCurrentUser(null);
  }
};
