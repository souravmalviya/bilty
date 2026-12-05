import { PodView } from '@/components/pod';

export default async function PodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PodView id={id} />;
}
