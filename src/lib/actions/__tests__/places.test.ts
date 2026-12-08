import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlacesAction, setPlaceMergeAction, updateMeetingPlaceMemoAction, updatePlaceLocationAction } from '../places';
import { getMeetingPlaceRecords, getMeetingsByIds, updateMeeting, updateMeetingsLocation } from '../../data-store';
import { ensureUserPermission } from '../permissions';
import { ensureMeetingAccess, accessibleGroupIds } from '../../services/access';
import { makeMeeting, makeUser } from './fixtures';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../data-store', () => ({ getMeetingPlaceRecords: vi.fn(), updateMeeting: vi.fn(), getMeetingsByIds: vi.fn(), updateMeetingsLocation: vi.fn() }));
vi.mock('../permissions', () => ({ ensureUserPermission: vi.fn() }));
vi.mock('../../services/access', () => ({ ensureMeetingAccess: vi.fn(), accessibleGroupIds: vi.fn(),
  canManageMeeting: (user: { id: string; role: string }, meeting: { creatorId: string }) => user.role === 'admin' || (user.role !== 'viewer' && meeting.creatorId === user.id) }));

const user = makeUser({ id: 'owner' });
const meeting = makeMeeting({ creatorId: user.id, isSettled: true });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ensureUserPermission).mockResolvedValue({ success: true, user });
  vi.mocked(ensureMeetingAccess).mockResolvedValue({ success: true, user, meeting });
  vi.mocked(accessibleGroupIds).mockResolvedValue(['g1']);
  vi.mocked(updateMeeting).mockImplementation(async (_id, updates) => ({ ...meeting, ...updates }));
});

describe('place memo', () => {
  it('saves a memo on a settled meeting without a revision check', async () => {
    const result = await updateMeetingPlaceMemoAction(meeting.id, '  국물 짬  ', user.id);
    expect(result).toEqual({ success: true, placeMemo: '국물 짬' });
    expect(ensureMeetingAccess).toHaveBeenCalledWith(meeting.id, user.id, true);
    expect(updateMeeting).toHaveBeenCalledWith(meeting.id, { placeMemo: '국물 짬' });
  });
  it('clears the memo when it is emptied', async () => {
    await updateMeetingPlaceMemoAction(meeting.id, '   ', user.id);
    expect(updateMeeting).toHaveBeenCalledWith(meeting.id, { placeMemo: undefined });
  });
  it('rejects users who cannot manage the meeting', async () => {
    vi.mocked(ensureMeetingAccess).mockResolvedValue({ success: false, error: '권한 없음' });
    expect((await updateMeetingPlaceMemoAction(meeting.id, '메모', 'other')).success).toBe(false);
    expect(updateMeeting).not.toHaveBeenCalled();
  });
  it('rejects overly long memos before reading anything', async () => {
    expect((await updateMeetingPlaceMemoAction(meeting.id, 'x'.repeat(2001), user.id)).success).toBe(false);
    expect(ensureMeetingAccess).not.toHaveBeenCalled();
  });
});

describe('place list', () => {
  it('reads only the meetings the user can access', async () => {
    vi.mocked(getMeetingPlaceRecords).mockResolvedValue([{ id: 'm', name: '모임', dateTime: new Date('2026-01-01'), locationName: '카페', placeMemo: '조용함' }]);
    const result = await getPlacesAction();
    expect(getMeetingPlaceRecords).toHaveBeenCalledWith({ userId: user.id, includeCreated: true, userFriendGroupIds: ['g1'] });
    expect(result.places[0].visits[0].memo).toBe('조용함');
  });
  it('returns nothing when the session is missing', async () => {
    vi.mocked(ensureUserPermission).mockResolvedValue({ success: false, error: '로그인 필요' });
    expect((await getPlacesAction()).success).toBe(false);
    expect(getMeetingPlaceRecords).not.toHaveBeenCalled();
  });
});

describe('place address and region', () => {
  it('updates only the meetings the user may change and reports the rest', async () => {
    vi.mocked(getMeetingsByIds).mockResolvedValue([makeMeeting({ id: 'mine', creatorId: user.id, isSettled: true }), makeMeeting({ id: 'theirs', creatorId: 'someone' })]);
    const result = await updatePlaceLocationAction(['mine', 'theirs'], ' 서울 마포구 와우산로 21 ', '서울특별시 마포구');
    expect(result).toEqual({ success: true, updated: 1, skipped: 1 });
    expect(updateMeetingsLocation).toHaveBeenCalledWith(['mine'], { locationAddress: '서울 마포구 와우산로 21', locationRegion: '서울 마포구' });
  });
  it('clears the saved region when it is emptied so it follows the address', async () => {
    vi.mocked(getMeetingsByIds).mockResolvedValue([makeMeeting({ id: 'mine', creatorId: user.id })]);
    await updatePlaceLocationAction(['mine'], '', '  ');
    expect(updateMeetingsLocation).toHaveBeenCalledWith(['mine'], { locationAddress: undefined, locationRegion: undefined });
  });
  it('rejects when none of the meetings can be changed', async () => {
    vi.mocked(getMeetingsByIds).mockResolvedValue([makeMeeting({ id: 'theirs', creatorId: 'someone' })]);
    expect((await updatePlaceLocationAction(['theirs'], '주소', '')).success).toBe(false);
    expect(updateMeetingsLocation).not.toHaveBeenCalled();
  });
  it('rejects viewers before reading meetings', async () => {
    vi.mocked(ensureUserPermission).mockResolvedValue({ success: false, error: '권한 없음' });
    expect((await updatePlaceLocationAction(['mine'], '주소', '')).success).toBe(false);
    expect(getMeetingsByIds).not.toHaveBeenCalled();
  });
});

describe('merging places', () => {
  it('gives every changeable visit the same merge key', async () => {
    vi.mocked(getMeetingsByIds).mockResolvedValue([makeMeeting({ id: 'a', creatorId: user.id }), makeMeeting({ id: 'b', creatorId: user.id }), makeMeeting({ id: 'c', creatorId: 'other' })]);
    expect(await setPlaceMergeAction(['a', 'b', 'c'], 'ChIJ123')).toEqual({ success: true, updated: 2, skipped: 1 });
    expect(updateMeetingsLocation).toHaveBeenCalledWith(['a', 'b'], { placeKey: 'merge:ChIJ123' });
  });
  it('reuses an existing merge key instead of nesting it', async () => {
    vi.mocked(getMeetingsByIds).mockResolvedValue([makeMeeting({ id: 'a', creatorId: user.id })]);
    await setPlaceMergeAction(['a'], 'merge:ChIJ123');
    expect(updateMeetingsLocation).toHaveBeenCalledWith(['a'], { placeKey: 'merge:ChIJ123' });
  });
  it('splits a merged place by clearing the key', async () => {
    vi.mocked(getMeetingsByIds).mockResolvedValue([makeMeeting({ id: 'a', creatorId: user.id })]);
    await setPlaceMergeAction(['a'], null);
    expect(updateMeetingsLocation).toHaveBeenCalledWith(['a'], { placeKey: undefined });
  });
});
