import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentSession } from '@/lib/auth/session';
import LoginForm from '@/components/auth/LoginForm';

async function AuthCheck() {
  await connection();
  const session = await getCurrentSession();
  if (session) {
    redirect('/dashboard');
  }
  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#F6F3EB] flex items-center justify-center">
          <div className="px-4 py-2.5 rounded-md bg-white border-2 border-[#161615] shadow-[3px_3px_0px_#161615] text-[#161615] font-mono text-xs font-bold">
            Memuat halaman masuk...
          </div>
        </div>
      }
    >
      <AuthCheck />
    </Suspense>
  );
}
