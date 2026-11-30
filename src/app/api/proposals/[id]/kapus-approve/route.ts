import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { mockStore } from '@/lib/db/mockStore';
import { requireRole } from '@/lib/rbac/requireRole';
import { assertProposalInScope } from '@/lib/rbac/scopeFilter';
import { kapusApprovalSchema } from '@/lib/rbac/dto';
import { verifyPassword } from '@/lib/auth/password';
import { sanitizePlainText } from '@/lib/security/sanitization';
import { logAuditEvent } from '@/lib/security/audit';
import { Role } from '@prisma/client';

/**
 * POST /api/proposals/[id]/kapus-approve
 * Persetujuan / Rekomendasi Kepala Pusat PPM (P05):
 * - FORWARD_DIREKTUR: Menyetujui kelayakan & meneruskan berkas ke penetapan Direktur (MENUNGGU_PENETAPAN)
 * - APPROVE_MONEV: Mengesahkan rekapitulasi Monev / laporan akhir (SELESAI)
 * - RETURN_REVISION: Mengembalikan berkas ke pengusul untuk revisi (REVISI)
 * Mempertahankan hak eksklusif DIREKTUR pada /api/proposals/[id]/approve-funding.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const authResult = await requireRole(
    request,
    [Role.KA_PPM],
    `KAPUS_APPROVE_${id}`
  );

  if (!authResult.authorized) {
    return authResult.response;
  }

  const { user, session, clientIp } = authResult;

  const isAllowed = await assertProposalInScope(id, session, 'KAPUS_APPROVE', clientIp);
  if (!isAllowed) {
    return NextResponse.json(
      { error: 'Akses ditolak: Anda tidak memiliki wewenang atas berkas ini' },
      { status: 403 }
    );
  }

  let proposal: any = null;
  try {
    proposal = await prisma.proposal.findUnique({ where: { id } });
  } catch {
    proposal = mockStore.proposals.find((p) => p.id === id);
  }

  if (!proposal) {
    return NextResponse.json({ error: 'Proposal tidak ditemukan' }, { status: 404 });
  }

  // Kunci Urutan Alur (Kontrol 2.3.1 - No Skipping Steps):
  // Persetujuan Kapus PPM tidak boleh melompati validasi CPL Program Studi.
  if (['DRAFT', 'MENUNGGU_VALIDASI_PRODI', 'DITOLAK'].includes(proposal.status)) {
    await logAuditEvent({
      actor_id: user.id,
      active_role: Role.KA_PPM,
      ip_address: clientIp,
      action_type: 'WORKFLOW_STEP_SKIP_BLOCKED',
      target_id: proposal.id,
      status_code: 409,
      details: `Persetujuan Kapus PPM ditolak karena status proposal '${proposal.status}' belum melewati validasi Prodi.`,
    });

    return NextResponse.json(
      {
        error: `Urutan alur tidak valid: Persetujuan Kapus PPM tidak dapat dilakukan pada berkas berstatus '${proposal.status}'.`,
      },
      { status: 409 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Format JSON tidak valid' }, { status: 400 });
  }

  const parsed = kapusApprovalSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || 'Permintaan persetujuan Kapus PPM tidak valid',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const { password, decision, catatan = '' } = parsed.data;
  const cleanCatatan = sanitizePlainText(catatan);

  // Verifikasi ulang kata sandi sebagai tanda tangan digital internal Kapus PPM
  let passwordHash = '';
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { password_hash: true },
    });
    if (dbUser) passwordHash = dbUser.password_hash;
  } catch {
    const mUser = mockStore.users.find((u) => u.id === user.id);
    if (mUser) passwordHash = mUser.password_hash;
  }

  const isPasswordValid = await verifyPassword(password, passwordHash);
  if (!isPasswordValid) {
    await logAuditEvent({
      actor_id: user.id,
      active_role: Role.KA_PPM,
      ip_address: clientIp,
      action_type: 'KAPUS_APPROVAL_AUTH_FAILED',
      target_id: proposal.id,
      status_code: 401,
      details: `Kegagalan konfirmasi kata sandi persetujuan Kapus PPM oleh ${user.nama_lengkap}.`,
    });

    return NextResponse.json(
      { error: 'Kata sandi konfirmasi salah. Persetujuan Kapus PPM ditolak.' },
      { status: 401 }
    );
  }

  const targetStatus =
    decision === 'APPROVE_MONEV'
      ? 'SELESAI'
      : decision === 'FORWARD_DIREKTUR'
      ? 'MENUNGGU_PENETAPAN'
      : 'REVISI';

  let updatedProposal: any = null;
  try {
    updatedProposal = await prisma.proposal.update({
      where: { id: proposal.id },
      data: { status: targetStatus },
    });
  } catch {
    proposal.status = targetStatus;
    updatedProposal = proposal;
  }

  await logAuditEvent({
    actor_id: user.id,
    active_role: Role.KA_PPM,
    ip_address: clientIp,
    action_type: `KAPUS_PPM_${decision}`,
    target_id: proposal.id,
    status_code: 200,
    details: `Kapus PPM (${user.nama_lengkap}) menetapkan keputusan ${decision} -> status '${targetStatus}' untuk '${proposal.judul}'. Catatan: ${cleanCatatan || '-'}`,
  });

  return NextResponse.json({
    success: true,
    message:
      decision === 'FORWARD_DIREKTUR'
        ? 'Berkas disetujui Kapus PPM dan diteruskan untuk penetapan pendanaan Direktur.'
        : decision === 'APPROVE_MONEV'
        ? 'Laporan / rekap Monev disahkan oleh Kepala Pusat PPM.'
        : 'Berkas dikembalikan kepada pengusul untuk revisi.',
    data: updatedProposal,
  });
}
