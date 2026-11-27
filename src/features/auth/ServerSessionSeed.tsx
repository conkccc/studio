'use client';

import { rememberServerSession, type ServerSessionSeed as Seed } from '@/lib/auth/client-session';

/**
 * Hands the session verified by the server layout to the client auth state.
 * Recorded during render: it must be in place before Firebase reports the
 * restored account, which happens asynchronously after mount.
 */
export function ServerSessionSeed({ seed }: { seed: Seed }) {
  if (typeof window !== 'undefined') rememberServerSession(seed);
  return null;
}
