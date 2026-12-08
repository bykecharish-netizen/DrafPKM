'use client';

import React from 'react';
import GatewayLanding from '@/components/portal/GatewayLanding';

/**
 * Gerbang Portal Utama tanpa mode simulasi peran client-side (ASVS V1 & V2).
 * Ruang kerja berbasis peran hanya dapat diakses setelah autentikasi server-side di /dashboard.
 */
export default function MainPortalClient() {
  return <GatewayLanding />;
}
