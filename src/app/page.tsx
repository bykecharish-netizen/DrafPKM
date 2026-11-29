import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentSession } from '@/lib/auth/session';
import GatewayLanding from '@/components/portal/GatewayLanding';

async function PortalGatewayGuard() {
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
        <div className="min-h-dvh w-full bg-[#F7F9FC] flex items-center justify-center">
          <div className="px-4 py-2 rounded-xl bg-white border border-[#E2E8F0] text-[#0F172A] text-xs font-medium inline-flex items-center gap-2.5">
            <span className="w-3.5 h-3.5 border-2 border-[#0B1628] border-t-transparent rounded-full animate-spin" />
            <span>Memuat Gerbang SIM-PKM...</span>
          </div>
        </div>
      }
    >
      <PortalGatewayGuard />
    </Suspense>
  );
}
