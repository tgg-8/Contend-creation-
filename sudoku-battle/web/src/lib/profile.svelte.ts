/** Eigenes Profil (Coins, Monster, Abenteuer). Der Code liegt nur auf diesem Gerät. */
import type { Enemy, Profile, PullResult } from '../../../shared/src/progress';
import { cleanProfileCode, isProfileCode } from '../../../shared/src/protocol';

export interface ProfileView {
  profile: Profile;
  enemy: Enemy;
  fightActive: boolean;
}

const KEY = 'sb:profile';

export const me = $state<{ code: string | null; view: ProfileView | null; error: string | null; loading: boolean }>({
  code: null,
  view: null,
  error: null,
  loading: false,
});

function stored(): string | null {
  try {
    const c = localStorage.getItem(KEY);
    return isProfileCode(c) ? c : null;
  } catch {
    return null;
  }
}

async function call(action: string, body: object = {}): Promise<{ view?: ProfileView; pull?: PullResult; error?: string }> {
  const res = await fetch(`/api/profile/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Profil': me.code ?? '' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { view?: ProfileView; pull?: PullResult; error?: string };
  if (data.view) me.view = data.view;
  if (!res.ok) throw new Error(data.error ?? 'Das hat nicht geklappt.');
  return data;
}

/** Profil laden oder (beim ersten Start) anlegen. */
export async function loadProfile(): Promise<void> {
  me.loading = true;
  me.error = null;
  try {
    me.code = stored();
    if (me.code) {
      try {
        await call('get');
        return;
      } catch {
        // Profil weg (oder Code ungültig) → neu anlegen
      }
    }
    const res = await fetch('/api/profile', { method: 'POST' });
    if (!res.ok) throw new Error('Profil konnte nicht angelegt werden.');
    const data = (await res.json()) as { code: string; view: ProfileView };
    me.code = data.code;
    me.view = data.view;
    localStorage.setItem(KEY, data.code);
  } catch {
    me.error = 'Ups, keine Verbindung. Bist du online?';
  } finally {
    me.loading = false;
  }
}

export async function refreshProfile(): Promise<void> {
  if (!me.code) return loadProfile();
  try {
    await call('get');
  } catch {
    /* später erneut */
  }
}

/** Mit Wiederherstellungscode ein anderes Profil auf dieses Gerät holen. */
export async function restoreProfile(input: string): Promise<void> {
  const code = cleanProfileCode(input);
  if (!isProfileCode(code)) throw new Error('Der Code hat 16 Zeichen.');
  const old = me.code;
  me.code = code;
  try {
    await call('get');
    localStorage.setItem(KEY, code);
  } catch {
    me.code = old;
    if (old) await call('get').catch(() => {});
    throw new Error('Diesen Code kennen wir nicht.');
  }
}

export const pullCapsule = async () => (await call('pull')).pull!;
export const selectMonster = (monster: string) => call('select', { monster });
export const renameMonster = (monster: string, name: string) => call('rename', { monster, name });
export const renamePlayer = (name: string) => call('name', { name });
export const setDifficulty = (difficulty: string) => call('difficulty', { difficulty });
