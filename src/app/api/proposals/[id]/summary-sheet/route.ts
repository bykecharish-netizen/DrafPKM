import { NextRequest, NextResponse } from 'next/server';
import { ProposalPhase, Role } from '@prisma/client';
import { requireAuth } from '@/lib/rbac/requireRole';
import { assertNoActorConflictOfInterest } from '@/lib/rbac/coiGuard';
import { fetchScopedProposalOr404, NO_CACHE_HEADERS } from '@/lib/rbac/proposalHelpers';
import { generatePengesahanPdf } from '@/services/documentService';
import { logAuditEvent, sanitizeLogInput } from '@/lib/security/audit';

/**
 * GET /api/proposals/[id]/summary-sheet
 * Menghasilkan & mengunduh Lembar Pengesahan / Ringkasan Pengajuan otomatis (PDF) dari database
 * menggunakan snapshot identitas + daftar anggota tim + QR digest verifikasi internal.
 * - Anti-IDOR (`fetchScopedProposalOr404`) & CoI guard.
 * - Menjaga anonimitas Double-Blind Review (REVIEWER diblokir pada Fase 1–4).
 * - Header keamanan ASVS V5: attachment, nosniff, private no-store.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const authResult = await requireAuth(request, `DOWNLOAD_SUMMARY_SHEET_${id}`);
  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;
  const scoped = await fetchScopedProposalOr404(id, session, 'DOWNLOAD_SUMMARY_SHEET', clientIp);
  if (!scoped.ok) {
    return scoped.response;
  }

  const { proposal } = scoped;

  if (activeRole === Role.REVIEWER) {
    const coiCheck = await assertNoActorConflictOfInterest(
      proposal.id,
      user.id,
      Role.REVIEWER,
      'DOWNLOAD_SUMMARY_SHEET',
      clientIp
    );
    if (coiCheck.hasConflict) {
      return NextResponse.json(
        { error: coiCheck.reason || 'Akses ditolak akibat Konflik Kepentingan.' },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }

    const isBlindReview =
      proposal.fase !== ProposalPhase.FASE_5_ADMINISTRASI_DAN_PELAKSANAAN &&
      proposal.fase !== ProposalPhase.FASE_6_PELAPORAN_DAN_PENGARSIPAN;
    if (isBlindReview) {
      return NextResponse.json(
        {
          error:
            'Lembar pengesahan memuat identitas pengusul dan tidak tersedia bagi Pereviu pada masa Double-Blind Review.',
        },
        { status: 403, headers: NO_CACHE_HEADERS }
      );
    }
  }

  try {
    const pdfBuffer = await generatePengesahanPdf(proposal);
    const safeId = proposal.id.replace(/[^a-zA-Z0-9_-]/g, '');

    await logAuditEvent({
      actorId: user.id,
      activeRole,
      action: 'DOWNLOAD_LEMBAR_PENGESAHAN',
      targetType: 'PROPOSAL',
      targetId: proposal.id,
      metadata: {
        nomorProposal: proposal.nomorProposal,
        status: proposal.status,
      },
      ipAddress: clientIp,
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="pengesahan-${safeId}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      },
    });
  } catch (err) {
    console.error(
      '[SUMMARY_SHEET_PDF_ERROR]',
      sanitizeLogInput(err instanceof Error ? err.message : 'Unknown PDF generation error')
    );
    return NextResponse.json(
      { error: 'Gagal menghasilkan dokumen lembar pengesahan.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
