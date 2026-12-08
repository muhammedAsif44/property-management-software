import { redirect } from 'next/navigation';

export default function StaffRedirectPage() {
  redirect('/settings/accounts');
}
