import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlacesAction, updateMeetingPlaceMemoAction } from '../places';
import { getMeetingPlaceRecords, updateMeeting } from '../../data-store';
import { ensureUserPermission } from '../permissions';
import { ensureMeetingAccess, accessibleGroupIds } from '../../services/access';
import { makeMeeting, makeUser } from './fixtures';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../data-store', () => ({ getMeetingPlaceRecords: vi.fn(), updateMeeting: vi.fn() }));
vi.mock('../permissions', () => ({ ensureUserPermission: vi.fn() }));
vi.mock('../../services/access', () => ({ ensureMeetingAccess: vi.fn(), accessibleGroupIds: vi.fn() }));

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
