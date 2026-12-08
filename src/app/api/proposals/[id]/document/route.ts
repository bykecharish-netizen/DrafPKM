import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, Role } from '@prisma/client';
import { requireAuth } from '@/lib/rbac/requireRole';
import { assertNoActorConflictOfInterest } from '@/lib/rbac/coiGuard';
import {
  NO_CACHE_HEADERS,
  fetchScopedProposalOr404,
} from '@/lib/rbac/proposalHelpers';
import { generateSignedDocumentToken } from '@/services/documentService';
import { readStoredProposalFile } from '@/lib/security/storage';
import { logAuditEvent } from '@/lib/security/audit';

/**
 * GET /api/proposals/[id]/document
 * Menyajikan berkas proposal/laporan secara aman (Anti-IDOR, CoI Guard, Blind Review,
 * dan paksaan header Content-Disposition: attachment + X-Content-Type-Options: nosniff).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireAuth(request, `GET_DOCUMENT_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'GET_PROPOSAL_DOCUMENT', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  if (activeRole === Role.REVIEWER) {
    const coiCheck = await assertNoActorConflictOfInterest(
      proposal.id,
      user.id,
      Role.REVIEWER,
      'GET_PROPOSAL_DOCUMENT',
      clientIp
    );
    if (coiCheck.hasConflict) {
      return NextResponse.json(
        { error: coiCheck.reason || 'Akses ditolak akibat Konflik Kepentingan.' },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }
  }

  const { searchParams } = new URL(request.url);
  const docKind = searchParams.get('kind'); // 'report' | 'proposal'
  const shouldDownload = searchParams.get('download') === 'true';

  const isBlindReview =
    activeRole === Role.REVIEWER &&
    proposal.fase !== ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN &&
    proposal.fase !== ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN;

  let effectiveFileUrl = isBlindReview
    ? proposal.sanitizedFileUrl || proposal.fileUrl
    : proposal.fileUrl;

  if (docKind === 'report' && !isBlindReview && proposal.laporanAkhirUrl) {
    effectiveFileUrl = proposal.laporanAkhirUrl;
  }

  const signedToken = generateSignedDocumentToken(proposal.id, user.id, activeRole, 30);

  await logAuditEvent({
    actorId: user.id,
    activeRole,
    action: isBlindReview ? 'ACCESS_DOCUMENT_BLIND_REVIEW' : 'ACCESS_DOCUMENT',
    targetType: docKind === 'report' ? 'LAPORAN' : 'PROPOSAL',
    targetId: proposal.id,
    metadata: {
      blindReview: isBlindReview,
      docKind: docKind || 'proposal',
    },
    ipAddress: clientIp,
  });

  if (shouldDownload && effectiveFileUrl && effectiveFileUrl.startsWith('/uploads/')) {
    const buffer = await readStoredProposalFile(effectiveFileUrl);
    if (buffer) {
      const safeId = proposal.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const downloadPrefix = docKind === 'report' ? 'laporan' : 'proposal';
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${downloadPrefix}-${safeId}.pdf"`,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        },
      });
    }

    return NextResponse.json(
      { error: 'Berkas fisik PDF belum tersedia di penyimpanan server.' },
      { status: 404, headers: NO_CACHE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      success: true,
      proposalId: proposal.id,
      judul: proposal.judul,
      fase: proposal.fase,
      isBlindReview,
      documentUrl: effectiveFileUrl,
      downloadUrl: `/api/proposals/${proposal.id}/document?download=true${
        docKind === 'report' ? '&kind=report' : ''
      }`,
      signedToken,
    },
    {
      status: 200,
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      },
    }
  );
}
