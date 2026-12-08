import type { Meeting } from './types';

/** Location fields of a meeting, as read for the place list. */
export type MeetingPlaceRecord = Pick<Meeting, 'id' | 'name' | 'dateTime' | 'locationName' | 'locationCoordinates' | 'locationPlaceId' | 'locationRegion' | 'locationAddress' | 'placeKey' | 'placeMemo'> & { creatorId?: string };

export type PlaceVisit = { meetingId: string; meetingName: string; dateTime: Date; memo?: string; /** The viewer may change this meeting. */ canEdit?: boolean };

export type PlaceSummary = {
  key: string;
  name: string;
  fullName: string;
  region: string;
  address?: string;
  placeId?: string;
  coordinates?: { lat: number; lng: number };
  /** Visits were joined by hand (see placeKey); they can be split again. */
  merged?: boolean;
  visits: PlaceVisit[];
};

export const UNKNOWN_REGION = '지역 미상';
export const PLACE_MEMO_MAX_LENGTH = 2000;
export const PLACE_ADDRESS_MAX_LENGTH = 200;
export const PLACE_REGION_MAX_LENGTH = 50;
/** Two places this close are treated as the same spot. */
const NEARBY_METERS = 80;

export const normalizePlaceText = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g, ' ').trim();

const ADDRESS_TOKEN = /^(대한민국|.+(특별시|광역시|특별자치시|특별자치도|도|시|군|구|동|읍|면|리|가|로|길|번길)|\d+(-\d+)?(번지|층)?|지하|B\d+)$/;

/**
 * Splits an older location name that holds both address and name:
 * "스타벅스 강남역점, 대한민국 서울특별시 강남구" or "대한민국 서울특별시 강남구 역삼동 스타벅스".
 * Names typed by hand, such as "을지로 골뱅이", are left alone.
 */
export function splitLocationName(locationName: string): { name: string; address?: string } {
  const text = locationName.trim();
  const comma = text.indexOf(',');
  if (comma > 0) {
    const address = text.slice(comma + 1).replace(/^\s*대한민국\s*/, '').trim();
    return { name: text.slice(0, comma).trim(), ...(address ? { address } : {}) };
  }
  const tokens = text.split(/\s+/).filter(Boolean);
  const startsAsAddress = tokens[0] === '대한민국' || (tokens.length > 1 && PROVINCE.test(tokens[0]));
  if (!startsAsAddress) return { name: text };
  let split = 0;
  while (split < tokens.length && (ADDRESS_TOKEN.test(tokens[split]) || PROVINCE.test(tokens[split]))) split++;
  const addressTokens = tokens.slice(0, split).filter(token => token !== '대한민국');
  if (split >= tokens.length) return { name: addressTokens.join(' ') || text };
  return { name: tokens.slice(split).join(' '), ...(addressTokens.length ? { address: addressTokens.join(' ') } : {}) };
}

/** The place's own name, without an address that older entries carried along. */
export const shortPlaceName = (locationName: string) => splitLocationName(locationName).name;

const PROVINCE = /^(.+(특별시|광역시|특별자치시|특별자치도|도)|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/;
const DISTRICT = /^.+(시|군|구)$/;

const SHORT_PROVINCE: Record<string, string> = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주', 대전광역시: '대전',
  울산광역시: '울산', 세종특별자치시: '세종', 경기도: '경기', 강원도: '강원', 강원특별자치도: '강원', 충청북도: '충북',
  충청남도: '충남', 전라북도: '전북', 전북특별자치도: '전북', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주',
};

/** "서울특별시  강남구" → "서울 강남구", so Google's and hand-typed regions group together. */
export function canonicalRegion(region: string): string {
  const [province, ...rest] = region.trim().split(/\s+/).filter(Boolean);
  if (!province) return '';
  return [SHORT_PROVINCE[province] || province, ...rest].join(' ');
}

/** Best-effort "서울 강남구" from a Korean address or address-like place name. */
export function regionFromLocationName(locationName: string): string {
  const tokens = locationName.split(/[\s,]+/).filter(Boolean).filter(token => token !== '대한민국' && token !== '한국');
  const provinceIndex = tokens.findIndex(token => PROVINCE.test(token));
  if (provinceIndex < 0) return UNKNOWN_REGION;
  const province = tokens[provinceIndex];
  // Addresses read "도 시 구" or, in reversed English-style output, "구 시 도".
  const district = [tokens[provinceIndex + 1], tokens[provinceIndex - 1]].find(token => token && DISTRICT.test(token) && !PROVINCE.test(token));
  return canonicalRegion(district ? `${province} ${district}` : province);
}

/** A region typed or saved for the meeting wins; otherwise it is read from the address, then the name. */
export function meetingRegion(meeting: Pick<Meeting, 'locationName' | 'locationRegion' | 'locationAddress'>): string {
  const saved = canonicalRegion(meeting.locationRegion || '');
  if (saved) return saved;
  const fromAddress = regionFromLocationName(meeting.locationAddress || '');
  return fromAddress !== UNKNOWN_REGION ? fromAddress : regionFromLocationName(meeting.locationName || '');
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (degrees: number) => degrees * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const addressKey = (address?: string) => normalizePlaceText(address || '').replace(/^대한민국\s*/, '').replace(/[\s,]/g, '');

/** "스타벅스 강남역점" and "스타벅스 강남역" are related; "스타벅스" and "이디야" are not. */
function relatedNames(a: string, b: string): boolean {
  const x = normalizePlaceText(shortPlaceName(a)).replace(/\s/g, ''), y = normalizePlaceText(shortPlaceName(b)).replace(/\s/g, '');
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x)));
}

/**
 * Whether a meeting was at the same place as any visit already in a group.
 * A shared address alone is not enough (one building holds many shops), so it
 * also needs a related name. Visits merged by hand (placeKey) always group together.
 */
function samePlace(members: readonly MeetingPlaceRecord[], meeting: MeetingPlaceRecord): boolean {
  return members.some(member => {
    // Two different hand merges stay apart; a new visit can still join a merged place by the rules below.
    if (member.placeKey && meeting.placeKey) return member.placeKey === meeting.placeKey;
    if (member.locationPlaceId && member.locationPlaceId === meeting.locationPlaceId) return true;
    if (normalizePlaceText(member.locationName) === normalizePlaceText(meeting.locationName)) return true;
    if (!relatedNames(member.locationName, meeting.locationName)) return false;
    const sameAddress = !!addressKey(member.locationAddress) && addressKey(member.locationAddress) === addressKey(meeting.locationAddress);
    const nearby = !!member.locationCoordinates && !!meeting.locationCoordinates
      && distanceMeters(member.locationCoordinates, meeting.locationCoordinates) <= NEARBY_METERS;
    return sameAddress || nearby;
  });
}

/** Groups meetings by the place they were held at, newest visit first. */
export function groupMeetingPlaces(meetings: readonly MeetingPlaceRecord[], canEdit?: (meeting: MeetingPlaceRecord) => boolean): PlaceSummary[] {
  const groups: { place: PlaceSummary; members: MeetingPlaceRecord[] }[] = [];
  const sorted = [...meetings].filter(meeting => meeting.locationName?.trim())
    .sort((a, b) => b.dateTime.getTime() - a.dateTime.getTime());
  for (const meeting of sorted) {
    const memo = meeting.placeMemo?.trim();
    const visit: PlaceVisit = { meetingId: meeting.id, meetingName: meeting.name, dateTime: meeting.dateTime, ...(memo ? { memo } : {}),
      ...(canEdit?.(meeting) ? { canEdit: true } : {}) };
    const existing = groups.find(group => samePlace(group.members, meeting));
    if (existing) {
      const place = existing.place;
      existing.members.push(meeting);
      place.visits.push(visit);
      place.placeId ||= meeting.locationPlaceId;
      place.coordinates ||= meeting.locationCoordinates;
      place.address ||= meeting.locationAddress?.trim() || splitLocationName(meeting.locationName).address;
      if (place.region === UNKNOWN_REGION) place.region = meetingRegion(meeting);
      if (meeting.placeKey && !place.merged) { place.key = meeting.placeKey; place.merged = true; }
      continue;
    }
    groups.push({ members: [meeting], place: {
      key: meeting.placeKey || meeting.locationPlaceId || `name:${normalizePlaceText(meeting.locationName)}`,
      name: shortPlaceName(meeting.locationName),
      fullName: meeting.locationName.trim(),
      region: meetingRegion(meeting),
      ...((meeting.locationAddress?.trim() || splitLocationName(meeting.locationName).address)
        ? { address: meeting.locationAddress?.trim() || splitLocationName(meeting.locationName).address } : {}),
      ...(meeting.locationPlaceId ? { placeId: meeting.locationPlaceId } : {}),
      ...(meeting.locationCoordinates ? { coordinates: meeting.locationCoordinates } : {}),
      ...(meeting.placeKey ? { merged: true } : {}),
      visits: [visit],
    } });
  }
  return groups.map(group => group.place);
}

/** Past places that look like what is being typed or picked, most relevant first. */
export function findSimilarPlaces(places: readonly PlaceSummary[], input: { name?: string; placeId?: string; coordinates?: { lat: number; lng: number } }, limit = 5): PlaceSummary[] {
  const query = normalizePlaceText(shortPlaceName(input.name || ''));
  const scored = places.flatMap(place => {
    if (input.placeId && place.placeId === input.placeId) return [{ place, score: 0 }];
    const name = normalizePlaceText(place.name), full = normalizePlaceText(place.fullName), address = normalizePlaceText(place.address || '');
    if (query && (name === query || full === normalizePlaceText(input.name || ''))) return [{ place, score: 1 }];
    if (input.coordinates && place.coordinates) {
      const meters = distanceMeters(input.coordinates, place.coordinates);
      if (meters <= NEARBY_METERS) return [{ place, score: 2 }];
    }
    if (query.length >= 1 && (name.includes(query) || full.includes(query) || address.includes(query) || (name.length >= 2 && query.includes(name)))) return [{ place, score: 3 }];
    return [];
  });
  return scored.sort((a, b) => a.score - b.score || b.place.visits[0].dateTime.getTime() - a.place.visits[0].dateTime.getTime())
    .slice(0, limit).map(entry => entry.place);
}

/** The place a meeting belongs to, if it was held at a known place. */
export function placeForMeeting(places: readonly PlaceSummary[], meetingId: string): PlaceSummary | undefined {
  return places.find(place => place.visits.some(visit => visit.meetingId === meetingId));
}

export type RegionGroup = { region: string; places: PlaceSummary[]; visitCount: number };

/** Regions ordered by most recent visit, each with its places. */
export function groupPlacesByRegion(places: readonly PlaceSummary[]): RegionGroup[] {
  const regions = new Map<string, PlaceSummary[]>();
  for (const place of places) regions.set(place.region, [...(regions.get(place.region) || []), place]);
  const latest = (group: PlaceSummary[]) => Math.max(...group.map(place => place.visits[0].dateTime.getTime()));
  return Array.from(regions, ([region, group]) => ({ region, places: group, visitCount: group.reduce((sum, place) => sum + place.visits.length, 0) }))
    .sort((a, b) => (a.region === UNKNOWN_REGION ? 1 : 0) - (b.region === UNKNOWN_REGION ? 1 : 0) || latest(b.places) - latest(a.places));
}
