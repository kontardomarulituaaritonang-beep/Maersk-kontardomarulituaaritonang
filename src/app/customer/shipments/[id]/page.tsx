import ShipmentDetail from '@/app/shipments/[id]/ShipmentDetail';

export default function Page({ params }: { params: { id: string } }) {
  return <ShipmentDetail id={Number(params.id)} isAdmin={false} />;
}