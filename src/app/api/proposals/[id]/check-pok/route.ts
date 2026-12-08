import { NextRequest, NextResponse } from 'next/server';
import {
  ProposalPhase,
  ProposalStatus,
  Role,
  StatusAnggaranPok,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { sanitizeProposalDto, sekretarisPokSchema } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/check-pok
 * Kewenangan SEKRETARIS_PPM (SOP Fase 2): Pemeriksaan ketersediaan anggaran terhadap POK PPM.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(request, [Role.SEKRETARIS_PPM], `CHECK_POK_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'SEKRETARIS_CHECK_POK', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK],
    actorId: user.id,
    activeRole: Role.SEKRETARIS_PPM,
    actionContext: 'SEKRETARIS_CHECK_POK',
    clientIp,
  });
  if (!guard.ok) {
    return guard.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Format JSON tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const parsed = sekretarisPokSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input pemeriksaan anggaran POK tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { available, paguAnggaran, catatan } = parsed.data;
  const nextStatus = available
    ? ProposalStatus.MENUNGGU_PENUNJUKAN_REVIEWER
    : ProposalStatus.DIKEMBALIKAN_ANGGARAN_POK;
  const pokStatus = available
    ? StatusAnggaranPok.TERSEDIA
    : StatusAnggaranPok.TIDAK_TERSEDIA;

  const cleanCatatan = catatan ? sanitizePlainText(catatan) : null;

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      statusAnggaranPok: pokStatus,
      ...(paguAnggaran !== undefined ? { paguAnggaran } : {}),
      catatanAnggaranPok: cleanCatatan,
      fase: ProposalPhase.FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU,
      status: nextStatus,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.SEKRETARIS_PPM,
    action: available ? 'SOP_POK_AVAILABLE' : 'SOP_POK_UNAVAILABLE',
    targetType: 'PROPOSAL',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      statusAnggaranPok: pokStatus,
      paguAnggaran: paguAnggaran ?? null,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: available
        ? 'Anggaran POK PPM tersedia. Proposal diteruskan ke Kepala Pusat PPM untuk penunjukan 3 Pereviu Internal.'
        : 'Anggaran POK tidak tersedia. Informasi penundaan/pengembalian dikirim ke Pemohon.',
      data: sanitizeProposalDto(updated, Role.SEKRETARIS_PPM, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
