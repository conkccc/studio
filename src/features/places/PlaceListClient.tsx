'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Loader2, MapPin, Pencil, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppData } from '@/hooks/use-app-data';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { setPlaceMergeAction, updateMeetingPlaceMemoAction, updatePlaceLocationAction } from '@/lib/client-actions';
import { groupPlacesByRegion, normalizePlaceText, PLACE_ADDRESS_MAX_LENGTH, PLACE_MEMO_MAX_LENGTH, PLACE_REGION_MAX_LENGTH, regionFromLocationName, UNKNOWN_REGION, type PlaceSummary, type PlaceVisit } from '@/lib/places';

const matches = (place: PlaceSummary, query: string) => !query || [place.name, place.fullName, place.region, place.address || '', ...place.visits.flatMap(visit => [visit.meetingName, visit.memo || ''])]
  .some(text => normalizePlaceText(text).includes(query));

function PlaceMergeSection({ place, allPlaces, onDone }: { place: PlaceSummary; allPlaces: PlaceSummary[]; onDone: () => void }) {
  const { toast } = useToast();
  const [targetKey, setTargetKey] = useState('');
  const [working, setWorking] = useState(false);
  const candidates = useMemo(() => allPlaces.filter(other => other.key !== place.key)
    .sort((a, b) => Number(b.region === place.region) - Number(a.region === place.region) || a.name.localeCompare(b.name, 'ko')), [allPlaces, place]);
  const run = async (meetingIds: string[], key: string | null, done: string) => {
    setWorking(true);
    try {
      const result = await setPlaceMergeAction(meetingIds, key);
      if (!result.success) { toast({ title: '처리 실패', description: result.error, variant: 'destructive' }); return; }
      toast({ title: done, description: result.skipped ? `수정 권한이 없는 모임 ${result.skipped}건은 바뀌지 않았습니다.` : undefined });
      onDone();
    } finally { setWorking(false); }
  };
  const target = candidates.find(other => other.key === targetKey);
  return (
    <div className="space-y-2 border-t pt-3">
      <Label htmlFor={`merge-${place.key}`} className="text-xs">같은 장소 합치기</Label>
      <div className="flex gap-2">
        <select id={`merge-${place.key}`} value={targetKey} onChange={event => setTargetKey(event.target.value)} disabled={working}
          className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm">
          <option value="">합칠 장소 선택</option>
          {candidates.map(other => <option key={other.key} value={other.key}>{other.name} · {other.region} · {other.visits.length}회</option>)}
        </select>
        <Button type="button" variant="outline" size="sm" disabled={!target || working}
          onClick={() => target && void run([...place.visits, ...target.visits].map(visit => visit.meetingId), target.key, '장소를 합쳤습니다.')}>합치기</Button>
      </div>
      <p className="text-xs text-muted-foreground">이름이나 주소가 조금 달라 따로 나온 장소를 하나로 묶습니다. 모임의 장소 이름은 바뀌지 않습니다.</p>
      {place.merged && (
        <Button type="button" variant="ghost" size="sm" disabled={working}
          onClick={() => void run(place.visits.map(visit => visit.meetingId), null, '합친 장소를 다시 나눴습니다.')}>합친 장소 다시 나누기</Button>
      )}
    </div>
  );
}

function PlaceLocationEditor({ place, allPlaces, onDone }: { place: PlaceSummary; allPlaces: PlaceSummary[]; onDone: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState(place.name);
  const [address, setAddress] = useState(place.address || '');
  const [region, setRegion] = useState(place.region === UNKNOWN_REGION ? '' : place.region);
  const [saving, setSaving] = useState(false);
  const fromAddress = regionFromLocationName(address);
  const save = async () => {
    setSaving(true);
    try {
      const result = await updatePlaceLocationAction(place.visits.map(visit => visit.meetingId), address, region, name);
      if (!result.success) { toast({ title: '저장 실패', description: result.error, variant: 'destructive' }); return; }
      toast({ title: '장소 정보를 저장했습니다.', description: result.skipped ? `수정 권한이 없는 모임 ${result.skipped}건은 바뀌지 않았습니다.` : undefined });
      onDone();
    } finally { setSaving(false); }
  };
  return (
    <form className="mt-3 space-y-3 rounded-md bg-muted/40 p-3" onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className="space-y-1">
        <Label htmlFor={`name-${place.key}`} className="text-xs">장소 이름</Label>
        <Input id={`name-${place.key}`} value={name} onChange={event => setName(event.target.value)} maxLength={100}
          placeholder="예: 스타벅스 강남역점" disabled={saving} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`address-${place.key}`} className="text-xs">주소</Label>
        <Input id={`address-${place.key}`} value={address} onChange={event => setAddress(event.target.value)} maxLength={PLACE_ADDRESS_MAX_LENGTH}
          placeholder="예: 서울 마포구 와우산로 21" disabled={saving} />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`region-${place.key}`} className="text-xs">지역</Label>
        <Input id={`region-${place.key}`} value={region} onChange={event => setRegion(event.target.value)} maxLength={PLACE_REGION_MAX_LENGTH}
          placeholder={fromAddress !== UNKNOWN_REGION ? `비우면 주소에서: ${fromAddress}` : '예: 서울 마포구'} disabled={saving} />
        <p className="text-xs text-muted-foreground">비워두면 주소로 지역을 정합니다. 이름·주소·지역은 이 장소의 방문 {place.visits.length}건에 함께 적용됩니다.</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={saving}>취소</Button>
        <Button type="submit" size="sm" disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}저장</Button>
      </div>
      <PlaceMergeSection place={place} allPlaces={allPlaces} onDone={onDone} />
    </form>
  );
}

function VisitMemoEditor({ visit, onDone }: { visit: PlaceVisit; onDone: () => void }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState(visit.memo || '');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const result = await updateMeetingPlaceMemoAction(visit.meetingId, draft);
      if (!result.success) { toast({ title: '저장 실패', description: result.error, variant: 'destructive' }); return; }
      toast({ title: '장소 메모를 저장했습니다.' });
      onDone();
    } finally { setSaving(false); }
  };
  return (
    <div className="mt-1.5 space-y-2">
      <Textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={PLACE_MEMO_MAX_LENGTH} rows={3} autoFocus
        aria-label={`${visit.meetingName} 장소 메모`} placeholder="예: 김치찌개는 짰음, 역 3번 출구에서 도보 5분" disabled={saving} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone} disabled={saving}>취소</Button>
        <Button type="button" size="sm" onClick={() => void save()} disabled={saving || draft.trim() === (visit.memo || '').trim()}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}메모 저장
        </Button>
      </div>
    </div>
  );
}

/** One visit: its date and meeting, its memo, and an inline memo editor for meetings the viewer may change. */
function VisitItem({ visit, compact }: { visit: PlaceVisit; compact?: boolean }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className={compact ? 'text-sm' : 'rounded bg-muted/50 px-2.5 py-1.5 text-sm'}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {compact ? (
            <Link href={`/meetings/${visit.meetingId}`} className="underline-offset-2 hover:underline">
              {format(visit.dateTime, 'yyyy년 M월 d일', { locale: ko })} · {visit.meetingName}
            </Link>
          ) : (
            <>
              <span className="mr-2 text-xs text-muted-foreground">{format(visit.dateTime, 'yy.M.d', { locale: ko })}</span>
              {!editing && <span className="whitespace-pre-wrap break-words">{visit.memo}</span>}
            </>
          )}
        </div>
        {visit.canEdit && !editing && (
          <Button type="button" variant="ghost" size="sm" className="h-6 shrink-0 px-2 text-xs" onClick={() => setEditing(true)}>
            {visit.memo ? '수정' : '메모 추가'}
          </Button>
        )}
      </div>
      {editing && <VisitMemoEditor visit={visit} onDone={() => setEditing(false)} />}
    </li>
  );
}

function PlaceRow({ place, allPlaces, canEdit }: { place: PlaceSummary; allPlaces: PlaceSummary[]; canEdit: boolean }) {
  const memos = place.visits.filter(visit => visit.memo);
  const [editing, setEditing] = useState(false);
  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="font-medium">{place.name}</p>
        <div className="flex items-center gap-1">
          <p className="text-xs text-muted-foreground">{place.visits.length}회 방문 · 최근 {format(place.visits[0].dateTime, 'yyyy.M.d', { locale: ko })}</p>
          {canEdit && !editing && (
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditing(true)} aria-label={`${place.name} 주소·지역 편집, 합치기`}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      {place.address ? <p className="mt-0.5 text-xs text-muted-foreground">{place.address}</p>
        : place.fullName !== place.name && <p className="mt-0.5 text-xs text-muted-foreground">{place.fullName}</p>}
      {editing && <PlaceLocationEditor place={place} allPlaces={allPlaces} onDone={() => setEditing(false)} />}
      {memos.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {memos.map(visit => <VisitItem key={visit.meetingId} visit={visit} />)}
        </ul>
      )}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs text-muted-foreground">
          방문한 모임 보기{place.visits.some(visit => visit.canEdit && !visit.memo) ? ' · 메모 추가' : ''}
        </summary>
        <ul className="mt-1.5 space-y-1">
          {place.visits.map(visit => <VisitItem key={visit.meetingId} visit={visit} compact />)}
        </ul>
      </details>
    </li>
  );
}

export function PlaceListClient() {
  const places = useAppData('places');
  const { userRole } = useAuth();
  const canEdit = userRole === 'admin' || userRole === 'user';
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
            <ul className="space-y-2">{group.places.map(place => <PlaceRow key={place.key} place={place} allPlaces={places.data?.places || []} canEdit={canEdit} />)}</ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
