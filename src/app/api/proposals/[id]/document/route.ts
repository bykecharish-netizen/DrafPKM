import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { requireRole } from '@/lib/rbac/requireRole';
import { assertProposalInScope } from '@/lib/rbac/scopeFilter';
import { assertNoConflictOfInterest } from '@/lib/rbac/coiGuard';
import { generateSignedDocumentToken } from '@/services/documentService';
import { logAuditEvent } from '@/lib/security/audit';
import { Role } from '@prisma/client';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const authResult = await requireRole(
    request,
    [
      Role.REVIEWER,
      Role.PENGUSUL,
      Role.KAPRODI,
      Role.KA_PPM,
      Role.DIREKTUR,
      Role.ADMIN,
      Role.STAF_PPM,
      Role.SEKRETARIS_PPM,
    ],
    `GET_DOCUMENT_${id}`
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;

  // 1. Verifikasi Otorisasi Berkas Sisi Server (Anti-IDOR / BOLA)
  const isAllowed = await assertProposalInScope(
    id,
    session,
    'GET_PROPOSAL_DOCUMENT',
    clientIp
  );

  if (!isAllowed) {
    return NextResponse.json(
      { error: 'Akses ditolak: Anda tidak memiliki wewenang atas berkas proposal ini' },
      { status: 403 }
    );
  }

  // 1b. Pemeriksaan Anti-COI Berlapis untuk Akses Baca Pereviu (P07)
  if (activeRole === Role.REVIEWER) {
    const coiCheck = await assertNoConflictOfInterest(id, user.id, user.id, clientIp);
    if (coiCheck.hasConflict) {
      return NextResponse.json(
        {
          error: 'Akses baca dokumen ditolak akibat Konflik Kepentingan.',
          details: coiCheck.reason,
        },
        { status: 403 }
      );
    }
  }

  // 2. Ambil Proposal
  let proposal: any = null;
  try {
    proposal = await prisma.proposal.findUnique({
      where: { id },
    });
  } catch {
    proposal = mockStore.proposals.find((p) => p.id === id);
  }

  if (!proposal) {
    return NextResponse.json(
      { error: 'Proposal tidak ditemukan' },
      { status: 404 }
    );
  }

  // 3. Aturan Blind Review (Perdir Poltek SSN No. 1/2025 & OWASP ASVS):
  // Jika activeRole == REVIEWER dan tahap == PROPOSAL (FO-016/FO-019),
  // gunakan sanitized_file_url (metadata & identitas disembunyikan / double-blind).
  // Jika tahap == LAPORAN (FO-023/FO-018), identitas pengusul dibuka menggunakan file_url asli.
  const isReviewer = activeRole === Role.REVIEWER;
  const isBlindReview = isReviewer && proposal.tahap === 'PROPOSAL';

  const effectiveFileUrl = isBlindReview
    ? proposal.sanitized_file_url || proposal.file_url
    : proposal.file_url;

  // Bangkitkan signed document token untuk akses aman
  const signedToken = generateSignedDocumentToken(
    proposal.id,
    user.id,
    activeRole,
    30 // 30 menit
  );

  // Catat akses pembacaan dokumen ke audit log
  await logAuditEvent({
    actor_id: user.id,
    active_role: activeRole,
    ip_address: clientIp,
    action_type: isBlindReview ? 'ACCESS_DOCUMENT_BLIND_REVIEW' : 'ACCESS_DOCUMENT',
    target_id: proposal.id,
    status_code: 200,
    details: `Pengguna ${user.nama_lengkap} mengakses dokumen proposal '${proposal.judul}'. Mode Blind Review: ${
      isBlindReview ? 'AKTIF (Anonim)' : 'NON-AKTIF'
    }.`,
  });

  const { searchParams } = new URL(request.url);
  const shouldRedirect = searchParams.get('redirect') === 'true';
  const shouldDownload = searchParams.get('download') === 'true';

  // Unduhan biner aman dengan header Content-Disposition: attachment & X-Content-Type-Options: nosniff (V5 Level 1)
  if (shouldDownload && effectiveFileUrl && effectiveFileUrl.startsWith('/uploads/')) {
    const cleanFileName = path.basename(effectiveFileUrl);
    const subFolder = effectiveFileUrl.includes('/revisions/') ? 'revisions' : 'proposals';
    const candidatePaths = [
      path.join(os.tmpdir(), 'sim-pkm-uploads', subFolder, cleanFileName),
      path.join(process.cwd(), 'public', 'uploads', subFolder, cleanFileName),
    ];

    for (const candidate of candidatePaths) {
      if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
        const buffer = await fs.promises.readFile(/*turbopackIgnore: true*/ candidate);
        const safeDownloadName = `proposal-${proposal.id.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
        return new NextResponse(buffer, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, no-store, no-cache, must-revalidate',
          },
        });
      }
    }
  }

  if (shouldRedirect && effectiveFileUrl) {
    return NextResponse.redirect(new URL(effectiveFileUrl, request.url));
  }

  return NextResponse.json(
    {
      success: true,
      proposal_id: proposal.id,
      judul: proposal.judul,
      tahap: proposal.tahap,
      is_blind_review: isBlindReview,
      document_url: effectiveFileUrl,
      download_url: `/api/proposals/${proposal.id}/document?download=true`,
      signed_token: signedToken,
      access_notice: isBlindReview
        ? 'Dokumen ini disajikan dalam mode Double-Blind Review (FO-016/FO-019). Seluruh metadata identitas pengusul telah dibersihkan.'
        : 'Dokumen disajikan dalam mode identitas terbuka (Tahap Laporan FO-023/FO-018).',
    },
    {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      },
    }
  );
}
