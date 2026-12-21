import { redirect } from 'next/navigation';
export function GET() {
  redirect('/customer/dashboard');
}