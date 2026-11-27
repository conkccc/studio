'use client';

import type { User as FirebaseUser } from 'firebase/auth';
import type { User } from '../types';

let csrfRequest: Promise<string> | undefined;
let pendingSession: { uid: string; request: Promise<User> } | undefined;
let pendingLogout: Promise<void> | undefined;
let sessionWrites: Promise<void> = Promise.resolve();
// The session the server last verified for this page, so a page load does not
// have to create a new session cookie when one is already valid.
let verifiedSession: { profile: User; issuedAtMs: number } | undefined;

/** Refresh the cookie in the background once it is this old, so active users stay signed in. */
export const SESSION_REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

export type ServerSessionSeed = { profile: Omit<User, 'createdAt'> & { createdAt: string }; issuedAtMs: number };

/** Records the session the server verified while rendering this page. */
export function rememberServerSession(seed: ServerSessionSeed) {
  if (pendingLogout) return;
  if (verifiedSession?.profile.id === seed.profile.id && verifiedSession.issuedAtMs >= seed.issuedAtMs) return;
  verifiedSession = { profile: { ...seed.profile, createdAt: new Date(seed.profile.createdAt) }, issuedAtMs: seed.issuedAtMs };
}

/** The verified profile for this Firebase account, if the server already has a session for it. */
export function reusableServerSession(uid: string, now = Date.now()): { profile: User; needsRefresh: boolean } | undefined {
  if (!verifiedSession || verifiedSession.profile.id !== uid) return undefined;
  return { profile: verifiedSession.profile, needsRefresh: now - verifiedSession.issuedAtMs > SESSION_REFRESH_AFTER_MS };
}

function enqueueSessionWrite<T>(write: () => Promise<T>): Promise<T> {
  const request = sessionWrites.then(write);
  sessionWrites = request.then(() => undefined, () => undefined);
  return request;
}

async function getCsrfToken(): Promise<string> {
  if (!csrfRequest) {
    csrfRequest = fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('로그인 보안 정보를 가져올 수 없습니다.');
        return (await response.json()).csrfToken as string;
      });
  }
  try {
    return await csrfRequest;
  } finally {
    csrfRequest = undefined;
  }
}

export async function establishServerSession(user: FirebaseUser): Promise<User> {
  if (pendingSession?.uid === user.uid) return pendingSession.request;
  pendingLogout = undefined;
  const request = enqueueSessionWrite(async () => {
    const [csrfToken, idToken] = await Promise.all([getCsrfToken(), user.getIdToken()]);
    const response = await fetch('/api/auth/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
      body: JSON.stringify({ idToken }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '서버 로그인에 실패했습니다.');
    const profile = { ...result.user, createdAt: new Date(result.user.createdAt) } as User;
    verifiedSession = { profile, issuedAtMs: Date.now() };
    return profile;
  });
  pendingSession = { uid: user.uid, request };
  try {
    return await request;
  } finally {
    if (pendingSession?.request === request) pendingSession = undefined;
  }
}

export async function clearServerSession(): Promise<void> {
  pendingSession = undefined;
  verifiedSession = undefined;
  if (pendingLogout) return pendingLogout;
  const request = enqueueSessionWrite(async () => {
    const csrfToken = await getCsrfToken();
    const response = await fetch('/api/auth/session', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrfToken },
    });
    if (!response.ok) throw new Error('서버에서 로그아웃할 수 없습니다. 다시 시도해주세요.');
  });
  pendingLogout = request;
  try { await request; }
  finally { if (pendingLogout === request) pendingLogout = undefined; }
}
