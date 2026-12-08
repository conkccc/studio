'use client';

import { useMemo } from 'react';
import { useWatch, type useForm } from 'react-hook-form';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { History } from 'lucide-react';
import { useAppData } from '@/hooks/use-app-data';
import { findSimilarPlaces, normalizePlaceText, UNKNOWN_REGION, type PlaceSummary } from '@/lib/places';
import { PastPlaceMemos } from './MeetingPlaceMemoCard';
import type { MeetingFormData } from './meeting-form-schema';

interface PastPlaceSuggestionsProps {
  form: ReturnType<typeof useForm<MeetingFormData>>;
  /** In edit mode, this meeting's own visit is not a "previous" visit. */
  currentMeetingId?: string;
  disabled?: boolean;
}

const visitSummary = (place: PlaceSummary) =>
  `${place.visits.length}회 방문 · 최근 ${format(place.visits[0].dateTime, 'yyyy.M.d', { locale: ko })}`;

/** Lists past places like the one being entered, and shows the notes left there before. */
export function PastPlaceSuggestions({ form, currentMeetingId, disabled }: PastPlaceSuggestionsProps) {
  const [name, coordinates, placeId] = useWatch({ control: form.control, name: ['locationName', 'locationCoordinates', 'locationPlaceId'] });
  const placesQuery = useAppData('places');

  const places = useMemo(() => (placesQuery.data?.places || []).map(place => ({
    ...place, visits: place.visits.filter(visit => visit.meetingId !== currentMeetingId),
  })).filter(place => place.visits.length), [placesQuery.data, currentMeetingId]);

  const similar = useMemo(() => name?.trim() || coordinates || placeId
    ? findSimilarPlaces(places, { name, placeId, coordinates }) : [], [places, name, coordinates, placeId]);

  // The place being entered is one visited before: same Google place, or exactly the same name.
  const current = similar.find(place => (placeId && place.placeId === placeId)
    || (!!name && normalizePlaceText(place.fullName) === normalizePlaceText(name)));
  const others = similar.filter(place => place !== current);

  const choose = (place: PlaceSummary) => {
    form.setValue('locationName', place.fullName, { shouldDirty: true, shouldValidate: true });
    form.setValue('locationCoordinates', place.coordinates, { shouldDirty: true, shouldValidate: true });
    form.setValue('locationPlaceId', place.placeId, { shouldDirty: true });
    form.setValue('locationRegion', place.region === UNKNOWN_REGION ? undefined : place.region, { shouldDirty: true });
    form.setValue('locationAddress', place.address || '', { shouldDirty: true, shouldValidate: true });
  };

  if (!current && !others.length) return null;
  return (
    <div className="space-y-3 rounded-md border bg-muted/20 p-3">
      {current && (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-medium"><History className="h-4 w-4 text-primary" />이전에 방문한 장소예요 · {visitSummary(current)}</p>
          <PastPlaceMemos visits={current.visits} emptyText="남겨진 장소 메모가 없습니다." />
        </div>
      )}
      {others.length > 0 && !disabled && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">비슷한 이전 방문 장소</p>
          <ul className="space-y-1">
            {others.map(place => {
              const memoCount = place.visits.filter(visit => visit.memo).length;
              return (
                <li key={place.key}>
                  <button type="button" onClick={() => choose(place)}
                    className="w-full rounded-md border bg-background px-3 py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="font-medium">{place.name}</span>
                    <span className="ml-2 text-xs text-muted-foreground">{place.region} · {visitSummary(place)}{memoCount ? ` · 메모 ${memoCount}개` : ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
