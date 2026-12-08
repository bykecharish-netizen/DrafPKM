import { NextResponse } from 'next/server';
import { ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import type { SessionWithUser } from '@/lib/auth/session';
import { uuidParamSchema } from '@/lib/rbac/dto';
import { getProposalScopeFilter } from '@/lib/rbac/scopeFilter';
import { assertNoActorConflictOfInterest } from '@/lib/rbac/coiGuard';
import { logAuditEvent } from '@/lib/security/audit';

export const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

export const PROPOSAL_DETAIL_INCLUDE = {
  pemohon: {
    select: {
      id: true,
      nip: true,
      namaLengkap: true,
      gelar: true,
      jabatan: true,
      email: true,
      prodi: true,
    },
  },
  members: {
    select: {
      id: true,
      userId: true,
      peranTim: true,
      user: {
        select: {
          id: true,
          nip: true,
          namaLengkap: true,
          gelar: true,
          email: true,
          prodi: true,
        },
      },
    },
  },
  reviews: {
    select: {
      id: true,
      proposalId: true,
      reviewerId: true,
      reviewerSlot: true,
      skPenunjukan: true,
      skorSubstansi: true,
      skorMetodologi: true,
      skorLuaran: true,
      skorTotal: true,
      rekomendasiHasil: true,
      catatanPenilaian: true,
      isLocked: true,
      submittedAt: true,
      statusVerifikasiRevisi: true,
      catatanVerifikasiRevisi: true,
      verifiedRevisiAt: true,
      reviewer: {
        select: {
          id: true,
          namaLengkap: true,
          gelar: true,
        },
      },
    },
    orderBy: {
      reviewerSlot: 'asc' as const,
    },
  },
};

export function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Validasi format UUID parameter route.
 */
export function validateUuidParam(id: string): { valid: true; id: string } | { valid: false; response: NextResponse } {
  const parsed = uuidParamSchema.safeParse(id);
  if (!parsed.success) {
    return {
      valid: false,
      response: NextResponse.json(
        { error: 'Format ID berkas tidak valid' },
        { status: 400, headers: NO_CACHE_HEADERS }
      ),
    };
  }
  return { valid: true, id: parsed.data };
}

/**
 * Mengambil proposal dengan filter cakupan peran server-side (Anti-IDOR).
 * Mengembalikan respons seragam 404 tanpa membocorkan eksistensi ID di luar cakupan.
 */
export async function fetchScopedProposalOr404(
  id: string,
  session: SessionWithUser,
  actionContext: string,
  clientIp: string
) {
  const idCheck = validateUuidParam(id);
  if (!idCheck.valid) {
    return { ok: false as const, response: idCheck.response };
  }

  const scopedWhere = getProposalScopeFilter(session, { id: idCheck.id });
  const proposal = await prisma.proposal.findFirst({
    where: scopedWhere,
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  if (!proposal) {
    await logAuditEvent({
      actorId: session.user.id,
      activeRole: session.activeRole,
      action: 'PROPOSAL_OUT_OF_SCOPE_OR_MISSING',
      targetType: 'PROPOSAL',
      targetId: idCheck.id,
      metadata: { actionContext, activeRole: session.activeRole },
      ipAddress: clientIp,
    });

    return {
      ok: false as const,
      response: NextResponse.json(
        { error: 'Proposal tidak ditemukan atau berada di luar wewenang peran Anda' },
        { status: 404, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  return { ok: true as const, proposal };
}

/**
 * Menegakkan State Machine SOP (menolak lompat tahap dengan 409) serta CoI Guard (menolak 403).
 */
export async function assertWorkflowStateAndNoCoi(params: {
  proposal: { id: string; status: ProposalStatus; pemohonId: string };
  allowedStatuses: ProposalStatus[];
  actorId: string;
  activeRole: Role;
  actionContext: string;
  clientIp: string;
}): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const { proposal, allowedStatuses, actorId, activeRole, actionContext, clientIp } = params;

  const coiCheck = await assertNoActorConflictOfInterest(
    proposal.id,
    actorId,
    activeRole,
    actionContext,
    clientIp
  );

  if (coiCheck.hasConflict) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: coiCheck.reason || 'Akses ditolak akibat Konflik Kepentingan.' },
        { status: 403, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  if (!allowedStatuses.includes(proposal.status)) {
    await logAuditEvent({
      actorId,
      activeRole,
      action: 'WORKFLOW_STEP_SKIP_BLOCKED',
      targetType: 'PROPOSAL',
      targetId: proposal.id,
      fromStatus: proposal.status,
      toStatus: null,
      metadata: {
        actionContext,
        expectedStatuses: allowedStatuses,
      },
      ipAddress: clientIp,
    });

    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `Urutan alur SOP tidak valid: tindakan '${actionContext}' tidak diizinkan pada status '${proposal.status}'.`,
        },
        { status: 409, headers: NO_CACHE_HEADERS }
      ),
    };
  }

  return { ok: true };
}
