import { PlaceListClient } from '@/features/places/PlaceListClient';

export default function PlacesPage() {
  return <div className="space-y-6">
    <header><h1 className="text-2xl font-semibold">방문 장소</h1><p className="mt-1 text-muted-foreground">지역별로 다녀온 장소와 남겨둔 메모를 확인하세요.</p></header>
    <PlaceListClient />
  </div>;
}
