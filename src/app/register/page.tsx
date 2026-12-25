import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentSession } from '@/lib/auth/session';
import RegisterForm from '@/components/auth/RegisterForm';

async function AuthCheck() {
  await connection();
  const session = await getCurrentSession();
  if (session) {
    redirect('/dashboard');
  }
  return <RegisterForm />;
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<RegisterForm />}>
      <AuthCheck />
    </Suspense>
  );
}
