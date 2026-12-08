'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Loader2, NotebookPen } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAppData } from '@/hooks/use-app-data';
import { updateMeetingPlaceMemoAction } from '@/lib/client-actions';
import { PLACE_MEMO_MAX_LENGTH, placeForMeeting, type PlaceVisit } from '@/lib/places';
import type { Meeting } from '@/lib/types';

interface MeetingPlaceMemoCardProps {
  meeting: Meeting;
  canEdit: boolean;
  currentUserId?: string;
  onSaved: (placeMemo: string) => void;
}

export function PastPlaceMemos({ visits, emptyText }: { visits: PlaceVisit[]; emptyText?: string }) {
  const withMemo = visits.filter(visit => visit.memo);
  if (!withMemo.length) return emptyText ? <p className="text-sm text-muted-foreground">{emptyText}</p> : null;
  return (
    <ul className="space-y-2">
      {withMemo.map(visit => (
        <li key={visit.meetingId} className="rounded-md border bg-muted/40 p-3 text-sm">
          <p className="mb-1 text-xs text-muted-foreground">
            {format(visit.dateTime, 'yyyy년 M월 d일', { locale: ko })} ·{' '}
            <Link href={`/meetings/${visit.meetingId}`} className="underline-offset-2 hover:underline">{visit.meetingName}</Link>
          </p>
          <p className="whitespace-pre-wrap break-words">{visit.memo}</p>
        </li>
      ))}
    </ul>
  );
}

export function MeetingPlaceMemoCard({ meeting, canEdit, currentUserId, onSaved }: MeetingPlaceMemoCardProps) {
  const { toast } = useToast();
  const [draft, setDraft] = useState(meeting.placeMemo || '');
  const [saving, setSaving] = useState(false);
  const places = useAppData('places', {}, !!meeting.locationName);
  useEffect(() => { setDraft(meeting.placeMemo || ''); }, [meeting.id, meeting.placeMemo]);

  const otherVisits = useMemo(() => {
    const place = placeForMeeting(places.data?.places || [], meeting.id);
    return place ? place.visits.filter(visit => visit.meetingId !== meeting.id) : [];
  }, [places.data, meeting.id]);

  const dirty = draft.trim() !== (meeting.placeMemo || '').trim();
  const save = async () => {
    setSaving(true);
    try {
      const result = await updateMeetingPlaceMemoAction(meeting.id, draft, currentUserId);
      if (!result.success) { toast({ title: '저장 실패', description: result.error, variant: 'destructive' }); return; }
      onSaved(result.placeMemo ?? '');
      toast({ title: '장소 메모를 저장했습니다.' });
    } finally { setSaving(false); }
  };

  if (!canEdit && !meeting.placeMemo && !otherVisits.some(visit => visit.memo)) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><NotebookPen className="h-5 w-5 text-primary" />장소 메모</CardTitle>
        <CardDescription>
          {meeting.locationName ? `${meeting.locationName} · ` : ''}음식 평가, 이동 방법처럼 다음 방문 때 참고할 내용을 남겨두세요. 정산 후에도 수정할 수 있습니다.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canEdit ? (
          <div className="space-y-2">
            <Textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={PLACE_MEMO_MAX_LENGTH} rows={4} aria-label="장소 메모"
              placeholder="예: 김치찌개는 짰음, 주차 불가 · 역 3번 출구에서 도보 5분" disabled={saving} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{draft.length}/{PLACE_MEMO_MAX_LENGTH}</span>
              <Button type="button" size="sm" onClick={() => void save()} disabled={!dirty || saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}메모 저장
              </Button>
            </div>
          </div>
        ) : meeting.placeMemo ? (
          <p className="whitespace-pre-wrap break-words text-sm">{meeting.placeMemo}</p>
        ) : null}
        {otherVisits.some(visit => visit.memo) && (
          <div className="space-y-2">
            <p className="text-sm font-medium">이 장소의 이전 방문 메모</p>
            <PastPlaceMemos visits={otherVisits} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
