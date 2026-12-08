'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAppData } from '@/hooks/use-app-data';
import { groupPlacesByRegion, normalizePlaceText, type PlaceSummary } from '@/lib/places';

const matches = (place: PlaceSummary, query: string) => !query || [place.name, place.fullName, place.region, ...place.visits.flatMap(visit => [visit.meetingName, visit.memo || ''])]
  .some(text => normalizePlaceText(text).includes(query));

function PlaceRow({ place }: { place: PlaceSummary }) {
  const memos = place.visits.filter(visit => visit.memo);
  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="font-medium">{place.name}</p>
        <p className="text-xs text-muted-foreground">{place.visits.length}회 방문 · 최근 {format(place.visits[0].dateTime, 'yyyy.M.d', { locale: ko })}</p>
      </div>
      {place.fullName !== place.name && <p className="mt-0.5 text-xs text-muted-foreground">{place.fullName}</p>}
      {memos.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {memos.map(visit => (
            <li key={visit.meetingId} className="rounded bg-muted/50 px-2.5 py-1.5 text-sm">
              <span className="mr-2 text-xs text-muted-foreground">{format(visit.dateTime, 'yy.M.d', { locale: ko })}</span>
              <span className="whitespace-pre-wrap break-words">{visit.memo}</span>
            </li>
          ))}
        </ul>
      )}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground">방문한 모임 보기</summary>
        <ul className="mt-1.5 space-y-1">
          {place.visits.map(visit => (
            <li key={visit.meetingId}>
              <Link href={`/meetings/${visit.meetingId}`} className="underline-offset-2 hover:underline">
                {format(visit.dateTime, 'yyyy년 M월 d일', { locale: ko })} · {visit.meetingName}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </li>
  );
}

export function PlaceListClient() {
  const places = useAppData('places');
  const [search, setSearch] = useState('');
  const query = normalizePlaceText(search);
  const regions = useMemo(() => groupPlacesByRegion((places.data?.places || []).filter(place => matches(place, query))), [places.data, query]);

  if (places.isLoading) return <p role="status" className="text-muted-foreground">방문 장소를 불러오고 있습니다.</p>;
  if (places.error) return <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm"><span>{places.error.message}</span><Button variant="outline" size="sm" onClick={() => void places.refetch()}>다시 시도</Button></div>;
  if (!places.data?.places.length) return <p className="text-muted-foreground">아직 장소가 입력된 모임이 없습니다.</p>;

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="장소, 지역, 메모 검색" className="pl-8" aria-label="방문 장소 검색" />
      </div>
      {!regions.length && <p className="text-muted-foreground">검색 결과가 없습니다.</p>}
      {regions.map(group => (
        <Card key={group.region}>
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-baseline gap-x-2 text-lg">
              <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-primary" />{group.region}</span>
              <span className="text-sm font-normal text-muted-foreground">장소 {group.places.length}곳 · 방문 {group.visitCount}회</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">{group.places.map(place => <PlaceRow key={place.key} place={place} />)}</ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
