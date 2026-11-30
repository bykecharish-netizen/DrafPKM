import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { requireRole } from '@/lib/rbac/requireRole';
import { assertProposalInScope } from '@/lib/rbac/scopeFilter';
import {
  validateReviewerAssignments,
  getEligibleReviewersForProposal,
} from '@/lib/rbac/coiGuard';
import { assignReviewersSchema } from '@/lib/rbac/dto';
import { logAuditEvent } from '@/lib/security/audit';
import { Role } from '@prisma/client';

/**
 * GET /api/proposals/[id]/assign-reviewers
 * Mengembalikan HANYA kandidat Pereviu yang lolos 3 filter server sekaligus (P07 & P08):
 * (a) Peran REVIEWER & status ketersediaan AKTIF (mengecualikan TUGAS_BELAJAR & NONAKTIF)
 * (b) kelompok_keilmuan cocok dengan proposal
 * (c) Bebas Konflik Kepentingan dari tim pengusul (ketua/anggota)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const authResult = await requireRole(
    request,
    [Role.KA_PPM, Role.SEKRETARIS_PPM, Role.STAF_PPM, Role.ADMIN],
    `GET_ELIGIBLE_REVIEWERS_${id}`
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  const { session, clientIp } = authResult;

  const isAllowed = await assertProposalInScope(
    id,
    session,
    'GET_ELIGIBLE_REVIEWERS',
    clientIp
  );

  if (!isAllowed) {
    return NextResponse.json(
      { error: 'Akses ditolak: Anda tidak memiliki wewenang mengelola berkas ini' },
      { status: 403 }
    );
  }

  const result = await getEligibleReviewersForProposal(id);
  if (!result.proposal) {
    return NextResponse.json(
      { error: 'Proposal tidak ditemukan' },
      { status: 404 }
    );
  }

  return NextResponse.json({
    success: true,
    proposal: result.proposal,
    data: result.eligible,
    excluded: result.excluded,
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const authResult = await requireRole(
    request,
    [Role.KA_PPM, Role.SEKRETARIS_PPM, Role.ADMIN],
    `ASSIGN_REVIEWERS_${id}`
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, activeRole, clientIp } = authResult;

  // 1. Verifikasi Otorisasi Berkas Sisi Server (Anti-IDOR / BOLA)
  const isAllowed = await assertProposalInScope(
    id,
    session,
    'ASSIGN_REVIEWERS',
    clientIp
  );

  if (!isAllowed) {
    return NextResponse.json(
      { error: 'Akses ditolak: Anda tidak memiliki wewenang mengelola berkas ini' },
      { status: 403 }
    );
  }

  // 2. Ambil Proposal dari Database
  let proposal: any = null;
  try {
    proposal = await prisma.proposal.findUnique({
      where: { id },
      include: {
        ketua: true,
        members: true,
      },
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

  // 2b. Kunci Urutan Alur (Kontrol 2.3.1 - No Skipping Steps):
  // Plotting penelaah dilarang melompati tahap Validasi CPL Prodi atau mengubah berkas final.
  const disallowedAssignStatuses = new Set([
    'DRAFT',
    'MENUNGGU_VALIDASI_PRODI',
    'DITOLAK',
    'DISETUJUI',
    'SELESAI',
  ]);
  if (disallowedAssignStatuses.has(proposal.status)) {
    await logAuditEvent({
      actor_id: user.id,
      active_role: activeRole,
      ip_address: clientIp,
      action_type: 'WORKFLOW_STEP_SKIP_BLOCKED',
      target_id: proposal.id,
      status_code: 409,
      details: `Penugasan penelaah ditolak karena status proposal saat ini '${proposal.status}' belum lolos validasi Prodi atau sudah final.`,
    });

    return NextResponse.json(
      {
        error: `Urutan alur tidak valid: Penugasan penelaah tidak dapat dilakukan pada berkas berstatus '${proposal.status}'.`,
      },
      { status: 409 }
    );
  }

  try {
    const rawBody = await request.json();

    // 3. Validasi Skema Input Zod Allowlist (1-3 penelaah, slot 1-3)
    const parseResult = assignReviewersSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          error: 'Format penugasan penelaah tidak valid',
          details: parseResult.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { assignments } = parseResult.data;

    // 4. Penegakan Aturan Anti-Konflik Kepentingan (Anti-COI Guard)
    const coiCheck = await validateReviewerAssignments(
      proposal.id,
      assignments,
      user.id,
      clientIp
    );

    if (!coiCheck.isValid) {
      return NextResponse.json(
        {
          error: 'Penunjukan penelaah ditolak otomatis oleh sistem (Konflik Kepentingan terdeteksi).',
          details: coiCheck.errors,
        },
        { status: 403 }
      );
    }

    // 4b. Penegakan 3 Syarat Kelayakan Server-Side (P07 & P08):
    // (a) Peran REVIEWER & status AKTIF (bukan TUGAS_BELAJAR / NONAKTIF),
    // (b) kelompok_keilmuan cocok dengan proposal, (c) Bebas COI.
    const eligibilityReport = await getEligibleReviewersForProposal(proposal.id);
    const eligibleIds = new Set(eligibilityReport.eligible.map((r) => r.id));
    const eligibilityErrors: string[] = [];

    for (const item of assignments) {
      if (!eligibleIds.has(item.reviewer_id)) {
        const excludedEntry = eligibilityReport.excluded.find((e) => e.id === item.reviewer_id);
        const reason = excludedEntry
          ? `${excludedEntry.nama_lengkap}: ${excludedEntry.exclusion_reasons.join('; ')}`
          : `Pengguna ID '${item.reviewer_id}' bukan penelaah aktif yang memenuhi syarat.`;
        eligibilityErrors.push(reason);
      }
    }

    if (eligibilityErrors.length > 0) {
      await logAuditEvent({
        actor_id: user.id,
        active_role: activeRole,
        ip_address: clientIp,
        action_type: 'REVIEWER_ASSIGNMENT_ELIGIBILITY_BLOCKED',
        target_id: proposal.id,
        status_code: 403,
        details: `Penugasan penelaah ditolak filter 3 syarat (P08): ${eligibilityErrors.join(' | ')}`,
      });

      return NextResponse.json(
        {
          error:
            'Penunjukan penelaah ditolak: Kandidat tidak memenuhi syarat (status AKTIF, kesesuaian kelompok keilmuan, & bebas COI).',
          details: eligibilityErrors,
        },
        { status: 403 }
      );
    }

    // 5. Simpan Penugasan Penelaah (Slot 1, 2, 3) dalam Transaksi Database
    try {
      await prisma.$transaction(async (tx) => {
        // Hapus penugasan lama untuk proposal ini jika ada pembaruan
        await tx.proposalReview.deleteMany({
          where: { proposal_id: proposal.id },
        });

        // Masukkan penugasan baru
        for (const item of assignments) {
          await tx.proposalReview.create({
            data: {
              proposal_id: proposal.id,
              reviewer_id: item.reviewer_id,
              reviewer_slot: item.reviewer_slot,
              skor: null,
              catatan: null,
              is_locked: false,
            },
          });
        }

        // Perbarui status proposal ke PENILAIAN_REVIEWER
        await tx.proposal.update({
          where: { id: proposal.id },
          data: {
            status: 'PENILAIAN_REVIEWER',
          },
        });
      });
    } catch {
      proposal.reviews = assignments.map((item, idx) => ({
        id: `pr-${Date.now()}-${idx}`,
        proposal_id: proposal.id,
        reviewer_id: item.reviewer_id,
        reviewer_slot: item.reviewer_slot,
        skor: null,
        catatan: null,
        is_locked: false,
        submitted_at: null,
      }));
      proposal.status = 'PENILAIAN_REVIEWER';
    }

    // 6. Catat ke Audit Log Permanen
    await logAuditEvent({
      actor_id: user.id,
      active_role: activeRole,
      ip_address: clientIp,
      action_type: 'ASSIGN_REVIEWERS',
      target_id: proposal.id,
      status_code: 200,
      details: `${activeRole} (${user.nama_lengkap}) menugaskan ${assignments.length} penelaah untuk proposal '${proposal.judul}'. Lolos filter 3 syarat (AKTIF, Keilmuan Cocok, Bebas COI).`,
    });

    return NextResponse.json({
      success: true,
      message: `Berhasil menugaskan ${assignments.length} penelaah tanpa konflik kepentingan.`,
    });
  } catch (error: any) {
    console.error('Error saat menugaskan reviewer:', error);
    return NextResponse.json(
      { error: error.message || 'Gagal memproses penugasan penelaah' },
      { status: 500 }
    );
  }
}
