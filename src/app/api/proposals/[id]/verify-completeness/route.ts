import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { JenisKegiatan, ProposalPhase, ProposalStatus, Role } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireRole } from '@/lib/rbac/requireRole';
import { sanitizeProposalDto, stafVerifyCompletenessSchema } from '@/lib/rbac/dto';
import {
  NO_CACHE_HEADERS,
  PROPOSAL_DETAIL_INCLUDE,
  assertWorkflowStateAndNoCoi,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * POST /api/proposals/[id]/verify-completeness
 * Kewenangan STAF_DATA_PPM (SOP Fase 1): Verifikasi kelengkapan berkas & penerbitan nomorProposal.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireRole(
    request,
    [Role.STAF_DATA_PPM],
    `VERIFY_COMPLETENESS_${id}`
  );
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(
    id,
    session,
    'STAF_VERIFY_COMPLETENESS',
    clientIp
  );
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  const guard = await assertWorkflowStateAndNoCoi({
    proposal,
    allowedStatuses: [ProposalStatus.MENUNGGU_VERIFIKASI_KELENGKAPAN],
    actorId: user.id,
    activeRole: Role.STAF_DATA_PPM,
    actionContext: 'STAF_VERIFY_COMPLETENESS',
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

  const parsed = stafVerifyCompletenessSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input verifikasi kelengkapan tidak valid' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const { complete, catatan } = parsed.data;
  let nomorProposal = parsed.data.nomorProposal
    ? sanitizePlainText(parsed.data.nomorProposal)
    : proposal.nomorProposal;

  if (complete && !nomorProposal) {
    const year = new Date().getFullYear();
    const total = await prisma.proposal.count();
    const jenisPrefix = proposal.jenisKegiatan === JenisKegiatan.PENELITIAN ? 'PEN' : 'PKM';
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    nomorProposal = `PRP-${jenisPrefix}-${year}-${String(total + 1).padStart(3, '0')}-${rand}`;
  }

  if (complete && nomorProposal && nomorProposal !== proposal.nomorProposal) {
    const duplicate = await prisma.proposal.findFirst({
      where: { nomorProposal, id: { not: proposal.id } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `Nomor proposal '${nomorProposal}' sudah digunakan.` },
        { status: 409, headers: NO_CACHE_HEADERS }
      );
    }
  }

  const nextFase = complete
    ? ProposalPhase.FASE_2_ANGGARAN_DAN_PENUGASAN_REVIU
    : ProposalPhase.FASE_1_PENGAJUAN_DAN_VALIDASI;
  const nextStatus = complete
    ? ProposalStatus.MENUNGGU_CEK_ANGGARAN_POK
    : ProposalStatus.DIKEMBALIKAN_KELENGKAPAN;

  const cleanCatatan = catatan ? sanitizePlainText(catatan) : null;

  const updated = await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      nomorProposal: complete ? nomorProposal : proposal.nomorProposal,
      kelengkapanBerkasValid: complete,
      catatanKelengkapan: cleanCatatan,
      fase: nextFase,
      status: nextStatus,
    },
    include: PROPOSAL_DETAIL_INCLUDE,
  });

  await logAuditEvent({
    actorId: user.id,
    activeRole: Role.STAF_DATA_PPM,
    action: 'SOP_PENCATATAN_PROPOSAL',
    targetType: 'PROPOSAL',
    targetId: proposal.id,
    fromStatus: proposal.status,
    toStatus: nextStatus,
    metadata: {
      nomorProposal: updated.nomorProposal,
      kelengkapanBerkasValid: complete,
      catatan: cleanCatatan,
    },
    ipAddress: clientIp,
  });

  return NextResponse.json(
    {
      success: true,
      message: complete
        ? `Berkas lengkap dan dicatat dengan nomor ${updated.nomorProposal}. Diteruskan ke Sekretaris PPM untuk cek POK.`
        : 'Berkas dikembalikan ke Pemohon untuk melengkapi dokumen.',
      data: sanitizeProposalDto(updated, Role.STAF_DATA_PPM, user.id),
    },
    { status: 200, headers: NO_CACHE_HEADERS }
  );
}
