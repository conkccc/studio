'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getMeetingPlaceRecords, updateMeeting } from '../data-store';
import { ensureUserPermission } from './permissions';
import { ensureMeetingAccess, accessibleGroupIds } from '../services/access';
import { groupMeetingPlaces, PLACE_MEMO_MAX_LENGTH, type PlaceSummary } from '../places';

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Every place the user's meetings were held at, with each visit's place memo. */
export async function getPlacesAction(): Promise<{ success: boolean; error?: string; places: PlaceSummary[] }> {
  try {
    const permission = await ensureUserPermission(undefined);
    if (!permission.success || !permission.user) return { success: false, error: permission.error, places: [] };
    const user = permission.user;
    const records = await getMeetingPlaceRecords({
      userId: user.role === 'admin' ? undefined : user.id,
      includeCreated: user.role !== 'viewer',
      userFriendGroupIds: user.role === 'admin' ? undefined : await accessibleGroupIds(user),
    });
    return { success: true, places: groupMeetingPlaces(records) };
  } catch (error) { return { success: false, error: errorText(error, '방문 장소를 불러오지 못했습니다.'), places: [] }; }
}

const memoInput = z.string().max(PLACE_MEMO_MAX_LENGTH, `장소 메모는 ${PLACE_MEMO_MAX_LENGTH}자 이내여야 합니다.`);

/** Place notes do not affect settlement, so they stay editable after the meeting is settled. */
export async function updateMeetingPlaceMemoAction(meetingId: string, memo: string, currentUserId?: string | null) {
  try {
    const parsed = memoInput.safeParse(memo);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const access = await ensureMeetingAccess(meetingId, currentUserId, true);
    if (!access.success) return { success: false, error: access.error };
    const value = parsed.data.trim();
    const meeting = await updateMeeting(meetingId, { placeMemo: value || undefined });
    revalidatePath(`/meetings/${meetingId}`); revalidatePath('/places');
    return { success: true, placeMemo: meeting?.placeMemo ?? '' };
  } catch (error) { return { success: false, error: errorText(error, '장소 메모를 저장하지 못했습니다.') }; }
}
