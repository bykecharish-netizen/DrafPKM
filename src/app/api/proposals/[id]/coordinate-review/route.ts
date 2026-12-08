import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import {
  sanitizeProposalDto,
  sekretarisCoordinateReviewSchema,
} from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  addDays,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/coordinate-review
 * Kewenangan SEKRETARIS_PPM (SOP Fase 3): Koordinasi & pemeriksaan hasil 3 pereviu
 * untuk menentukan pengembalian revisi (SLA 3 hari), penerusan ke draf Nota Dinas, atau penolakan.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.SEKRETARIS_PPM],
    `COORDINATE_REVIEW_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(
    id,
    session,
    'COORDINATE_REVIEW',
    clientIp
  );
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_KOORDINASI_HASIL_REVIU],
    actorId: user.id,
    activeRole: Role.SEKRETARIS_PPM,
    actionContext: 'SEKRETARIS_COORDINATE_REVIEW',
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

  const parsed = sekretarisCoordinateReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input koordinasi reviu tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { decision, catatan } = parsed.data;
  const cleanCatatan = catatan ? sanitizePlainText(catatan) : null;
  const now = new Date();

  let nextFase: ProposalPhase = ProposalPhase.FASE_3_REVIU_DAN_REVISI;
  let nextStatus: ProposalStatus = ProposalStatus.REVISI_HASIL_REVIU;
  let slaUpdate: Record<string, Date> = {};

  if (decision === 'MINTA_REVISI_PEMOHON') {
    nextFase = ProposalPhase.FASE_3_REVIU_DAN_REVISI;
    nextStatus = ProposalStatus.REVISI_HASIL_REVIU;
    slaUpdate = {
      slaRevisiMulaiAt: now,
      slaRevisiBatasAt: addDays(now, 3),
    };
  } else if (decision === 'TERUSKAN_NOTA_DINAS') {
    nextFase = ProposalPhase.FASE_4_NOTA_DINAS_DAN_DISPOSISI;
    nextStatus = ProposalStatus.MENUNGGU_DRAF_NOTA_DINAS;
  } else {
    nextFase = ProposalPhase.FASE_3_REVIU_DAN_REVISI;
    nextStatus = ProposalStatus.DITOLAK;
  }

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      fase: nextFase,
      status: nextStatus,
      ...slaUpdate,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.SEKRETARIS_PPM,
    action: 'SOP_PENCATATAN_HASIL_REVIU',
    targetType: 'HASIL_REVIU',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      decision,
      skorRataRata: proposal.skorRataRata,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message:
        decision === 'TERUSKAN_NOTA_DINAS'
          ? 'Hasil reviu dikoordinasikan dan diteruskan ke Admin Umum PPM untuk penyusunan draf Nota Dinas Pengantar.'
          : decision === 'MINTA_REVISI_PEMOHON'
          ? 'Proposal dikembalikan ke Pemohon untuk revisi (SLA 3 hari).'
          : 'Proposal dinyatakan ditolak berdasarkan koordinasi hasil reviu.',
      data: sanitizeProposalDto(updated, Role.SEKRETARIS_PPM, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
