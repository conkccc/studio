'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getMeetingPlaceRecords, getMeetingsByIds, updateMeeting, updateMeetingsLocation } from '../data-store';
import { ensureUserPermission } from './permissions';
import { ensureMeetingAccess, accessibleGroupIds, canManageMeeting } from '../services/access';
import { canonicalRegion, groupMeetingPlaces, PLACE_ADDRESS_MAX_LENGTH, PLACE_MEMO_MAX_LENGTH, PLACE_REGION_MAX_LENGTH, type PlaceSummary } from '../places';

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
    return { success: true, places: groupMeetingPlaces(records, record => !!record.creatorId && canManageMeeting(user, { creatorId: record.creatorId })) };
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

const locationInput = z.object({
  meetingIds: z.array(z.string().min(1).max(128).refine(id => !id.includes('/'))).min(1).max(500),
  name: z.string().trim().max(100, '장소 이름은 100자 이내여야 합니다.').optional(),
  address: z.string().trim().max(PLACE_ADDRESS_MAX_LENGTH, `주소는 ${PLACE_ADDRESS_MAX_LENGTH}자 이내여야 합니다.`),
  region: z.string().trim().max(PLACE_REGION_MAX_LENGTH, `지역은 ${PLACE_REGION_MAX_LENGTH}자 이내여야 합니다.`),
});

/**
 * Sets the address and region for every visit of one place. Only meetings the
 * user may change are updated; the rest are reported as skipped. An empty
 * region lets the region follow the address again.
 */
export async function updatePlaceLocationAction(meetingIds: string[], address: string, region: string, name?: string) {
  try {
    const parsed = locationInput.safeParse({ meetingIds, address, region, name });
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message, updated: 0, skipped: 0 };
    const permission = await ensureUserPermission(undefined, { requiredRole: ['user', 'admin'] });
    if (!permission.success || !permission.user) return { success: false, error: permission.error, updated: 0, skipped: 0 };
    const user = permission.user;
    const meetings = await getMeetingsByIds(parsed.data.meetingIds);
    const editable = meetings.filter(meeting => canManageMeeting(user, meeting)).map(meeting => meeting.id);
    const skipped = new Set(parsed.data.meetingIds).size - editable.length;
    if (!editable.length) return { success: false, error: '이 장소의 모임을 수정할 권한이 없습니다.', updated: 0, skipped };
    await updateMeetingsLocation(editable, {
      // An empty name keeps each meeting's own name.
      ...(parsed.data.name ? { locationName: parsed.data.name } : {}),
      locationAddress: parsed.data.address || undefined,
      locationRegion: canonicalRegion(parsed.data.region) || undefined,
    });
    revalidatePath('/places');
    return { success: true, updated: editable.length, skipped };
  } catch (error) { return { success: false, error: errorText(error, '장소 정보를 저장하지 못했습니다.'), updated: 0, skipped: 0 }; }
}

const mergeInput = z.object({
  meetingIds: z.array(z.string().min(1).max(128).refine(id => !id.includes('/'))).min(1).max(500),
  placeKey: z.string().trim().min(1).max(300).nullable(),
});

/**
 * Joins the visits of places that are really one place (placeKey set), or
 * splits a hand-merged place again (placeKey null). Only meetings the user may
 * change are updated; the rest are reported as skipped.
 */
export async function setPlaceMergeAction(meetingIds: string[], placeKey: string | null) {
  try {
    const parsed = mergeInput.safeParse({ meetingIds, placeKey });
    if (!parsed.success) return { success: false, error: '합칠 장소를 확인해주세요.', updated: 0, skipped: 0 };
    const permission = await ensureUserPermission(undefined, { requiredRole: ['user', 'admin'] });
    if (!permission.success || !permission.user) return { success: false, error: permission.error, updated: 0, skipped: 0 };
    const user = permission.user;
    const meetings = await getMeetingsByIds(parsed.data.meetingIds);
    const editable = meetings.filter(meeting => canManageMeeting(user, meeting)).map(meeting => meeting.id);
    const skipped = new Set(parsed.data.meetingIds).size - editable.length;
    if (!editable.length) return { success: false, error: '이 장소의 모임을 수정할 권한이 없습니다.', updated: 0, skipped };
    await updateMeetingsLocation(editable, { placeKey: parsed.data.placeKey ? `merge:${parsed.data.placeKey.replace(/^merge:/, '')}` : undefined });
    revalidatePath('/places');
    return { success: true, updated: editable.length, skipped };
  } catch (error) { return { success: false, error: errorText(error, '장소를 합치지 못했습니다.'), updated: 0, skipped: 0 }; }
}
