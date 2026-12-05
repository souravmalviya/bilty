import { LoadView } from '@/components/load-view';

export default async function LoadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LoadView id={id} />;
}
