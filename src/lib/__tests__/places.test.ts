import { describe, expect, it } from 'vitest';
import { canonicalRegion, findSimilarPlaces, meetingRegion, groupMeetingPlaces, groupPlacesByRegion, placeForMeeting, regionFromLocationName, shortPlaceName, UNKNOWN_REGION, type MeetingPlaceRecord } from '../places';

const record = (id: string, date: string, locationName: string, extra: Partial<MeetingPlaceRecord> = {}): MeetingPlaceRecord =>
  ({ id, name: `모임 ${id}`, dateTime: new Date(date), locationName, ...extra });

describe('place names and regions', () => {
  it('shortens a Google description to the place name', () => {
    expect(shortPlaceName('스타벅스 강남역점, 대한민국 서울특별시 강남구 강남대로 396')).toBe('스타벅스 강남역점');
  });
  it('reads the region from Korean addresses in either order', () => {
    expect(regionFromLocationName('대한민국 서울특별시 강남구 테헤란로 1')).toBe('서울 강남구');
    expect(regionFromLocationName('해운대 해수욕장, 해운대구 부산광역시 대한민국')).toBe('부산 해운대구');
    expect(regionFromLocationName('제주특별자치도 서귀포시 중문관광로')).toBe('제주 서귀포시');
    expect(regionFromLocationName('우리집')).toBe(UNKNOWN_REGION);
  });
  it('shortens province names so typed and Google regions group together', () => {
    expect(canonicalRegion('  서울특별시   마포구 ')).toBe('서울 마포구');
    expect(canonicalRegion('경기도 성남시 분당구')).toBe('경기 성남시 분당구');
    expect(canonicalRegion('')).toBe('');
  });
  it('prefers the saved region, then the address, then the name', () => {
    expect(meetingRegion({ locationName: '우리집', locationRegion: '부산광역시 수영구', locationAddress: '서울 마포구 1' })).toBe('부산 수영구');
    expect(meetingRegion({ locationName: '우리집', locationAddress: '서울특별시 마포구 와우산로 21' })).toBe('서울 마포구');
    expect(meetingRegion({ locationName: '대한민국 인천광역시 중구', locationAddress: '모름' })).toBe('인천 중구');
  });
});

describe('grouping visits by place', () => {
  const meetings = [
    record('a', '2026-01-01', '고기집, 대한민국 서울특별시 마포구', { locationPlaceId: 'p1', placeMemo: '고기 질김' }),
    record('b', '2026-06-01', '고기집 본점', { locationPlaceId: 'p1', locationRegion: '서울 마포구', placeMemo: '  ' }),
    record('c', '2026-03-01', '카페 A', { locationCoordinates: { lat: 37.5, lng: 127 } }),
    record('d', '2026-04-01', '카페 A', { locationCoordinates: { lat: 37.5001, lng: 127 }, placeMemo: '주차 불가' }),
    record('e', '2026-05-01', '  '),
  ];
  const places = groupMeetingPlaces(meetings);

  it('merges visits to the same Google place and the same named spot, newest first', () => {
    expect(places).toHaveLength(2);
    const meat = places.find(place => place.placeId === 'p1')!;
    expect(meat.visits.map(visit => visit.meetingId)).toEqual(['b', 'a']);
    expect(meat.visits[0].memo).toBeUndefined();
    expect(meat.region).toBe('서울 마포구');
    expect(places.find(place => place.name === '카페 A')!.visits).toHaveLength(2);
  });
  it('skips meetings without a location', () => {
    expect(placeForMeeting(places, 'e')).toBeUndefined();
    expect(placeForMeeting(places, 'd')?.name).toBe('카페 A');
  });
  it('suggests places by Google ID, name, or partial text', () => {
    expect(findSimilarPlaces(places, { placeId: 'p1' })[0].placeId).toBe('p1');
    expect(findSimilarPlaces(places, { name: '카페' }).map(place => place.name)).toEqual(['카페 A']);
    expect(findSimilarPlaces(places, { name: '고기' })[0].placeId).toBe('p1');
    expect(findSimilarPlaces(places, { name: '없는곳' })).toEqual([]);
  });
  it('groups places by region and keeps unknown regions last', () => {
    const regions = groupPlacesByRegion(places);
    expect(regions.map(group => group.region)).toEqual(['서울 마포구', UNKNOWN_REGION]);
    expect(regions[0].visitCount).toBe(2);
  });
});

describe('deciding two visits were at the same place', () => {
  const group = (...meetings: MeetingPlaceRecord[]) => groupMeetingPlaces(meetings).map(place => place.visits.map(visit => visit.meetingId).sort());
  it('joins visits with the same address and related names', () => {
    expect(group(record('a', '2026-01-01', '스타벅스 강남역점', { locationAddress: '서울 강남구 강남대로 396' }),
      record('b', '2026-02-01', '스타벅스 강남역', { locationAddress: '대한민국 서울 강남구 강남대로 396' }))).toEqual([['a', 'b']]);
  });
  it('keeps different shops in the same building apart', () => {
    expect(group(record('a', '2026-01-01', '스타벅스', { locationAddress: '서울 강남구 강남대로 396' }),
      record('b', '2026-02-01', '이디야', { locationAddress: '서울 강남구 강남대로 396' }))).toHaveLength(2);
  });
  it('joins the same name even when Google gave different place IDs', () => {
    expect(group(record('a', '2026-01-01', '고기집', { locationPlaceId: 'p1' }), record('b', '2026-02-01', '고기집', { locationPlaceId: 'p2' }))).toEqual([['a', 'b']]);
  });
  it('joins visits merged by hand and lets new visits join them', () => {
    const places = groupMeetingPlaces([
      record('a', '2026-01-01', '스벅', { placeKey: 'merge:x' }),
      record('b', '2026-02-01', '스타벅스 강남역점', { placeKey: 'merge:x' }),
      record('c', '2026-03-01', '스타벅스 강남역점'),
    ]);
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({ key: 'merge:x', merged: true });
    expect(places[0].visits).toHaveLength(3);
  });
  it('keeps two different hand merges apart', () => {
    expect(group(record('a', '2026-01-01', '카페', { placeKey: 'merge:x' }), record('b', '2026-02-01', '카페', { placeKey: 'merge:y' }))).toHaveLength(2);
  });
});
