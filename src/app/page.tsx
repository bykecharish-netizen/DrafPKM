import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { getCurrentSession } from '@/lib/auth/session';
import GatewayLanding from '@/components/portal/GatewayLanding';

async function PortalGatewayGuard() {
  await connection();
  const session = await getCurrentSession();

  if (session) {
    redirect('/dashboard');
  }

  return <GatewayLanding />;
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh w-full bg-[#F6F3EB] flex items-center justify-center">
          <div className="px-4 py-2.5 rounded-md bg-white border-2 border-[#161615] shadow-[3px_3px_0px_#161615] text-[#161615] text-xs font-bold inline-flex items-center gap-2.5">
            <span className="w-3.5 h-3.5 border-2 border-[#161615] border-t-transparent rounded-full animate-spin" />
            <span>Memuat Gerbang SIM-PKM...</span>
          </div>
        </div>
      }
    >
      <PortalGatewayGuard />
    </Suspense>
  );
}
