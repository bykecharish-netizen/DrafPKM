'use client';

import React, { useState, useEffect } from 'react';
import { AlertCircle, ShieldAlert, UserCheck, Users, X } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';

interface ReviewerOption {
  id: string;
  nip: string;
  namaLengkap: string;
  gelar: string | null;
  jabatan: string | null;
  prodi: string | null;
  kelompokKeilmuan: string | null;
  availabilityStatus: string;
}

interface ExcludedReviewerOption extends ReviewerOption {
  exclusionReasons: string[];
}

interface AssignReviewersModalProps {
  isOpen: boolean;
  proposal: SopProposalItem | null;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

export default function AssignReviewersModal({
  isOpen,
  proposal,
  onClose,
  onSuccess,
}: AssignReviewersModalProps) {
  const [eligible, setEligible] = useState<ReviewerOption[]>([]);
  const [excluded, setExcluded] = useState<ExcludedReviewerOption[]>([]);
  const [slot1, setSlot1] = useState('');
  const [slot2, setSlot2] = useState('');
  const [slot3, setSlot3] = useState('');
  const [skPenunjukan, setSkPenunjukan] = useState('SK-DIR/015/IX/2026');
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectMode, setShowRejectMode] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(Boolean(isOpen && proposal?.id));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !proposal?.id) return;
    let cancelled = false;

    fetch(apiUrl(`/api/proposals/${proposal.id}/assign-reviewers`), {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success) {
          setEligible(Array.isArray(data.data) ? data.data : []);
          setExcluded(Array.isArray(data.excluded) ? data.excluded : []);
        } else {
          setEligible([]);
          setExcluded([]);
          setErrorMessage(data.error || 'Gagal memuat kandidat pereviu.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setEligible([]);
        setExcluded([]);
        setErrorMessage('Gagal memuat kandidat pereviu dari server.');
      })
      .finally(() => {
        if (!cancelled) setIsFetching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, proposal?.id]);

  if (!isOpen || !proposal) return null;

  const selectedIds = [slot1, slot2, slot3].filter(Boolean);
  const hasDuplicates = new Set(selectedIds).size !== selectedIds.length;
  const hasExactThree = selectedIds.length === 3 && !hasDuplicates;

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (selectedIds.length !== 3) {
      setErrorMessage(
        'Sesuai SOP 28/PS/09/2026, Kepala Pusat PPM wajib menunjuk tepat 3 orang Pereviu Internal.'
      );
      return;
    }

    if (hasDuplicates) {
      setErrorMessage('Ketiga slot pereviu harus diisi oleh 3 dosen yang berbeda.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/assign-reviewers`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignments: [
            { reviewerId: slot1, reviewerSlot: 1 },
            { reviewerId: slot2, reviewerSlot: 2 },
            { reviewerId: slot3, reviewerSlot: 3 },
          ],
          skPenunjukan: skPenunjukan.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menugaskan 3 Pereviu Internal');
      }

      onClose();
      onSuccess(data.message);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRejectProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/kapus-decision`), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approved: false,
          catatan: rejectReason.trim() || 'Proposal tidak disetujui lanjut ke tahap reviu.',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses keputusan Kapus PPM');
      }

      onClose();
      onSuccess(data.message);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Terjadi kesalahan sistem');
    } finally {
      setIsLoading(false);
    }
  };

  const renderSlotSelect = (
    slotLabel: string,
    value: string,
    setter: (v: string) => void,
    otherSelected: string[]
  ) => (
    <div>
      <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
        {slotLabel} *
      </label>
      <select
        required
        value={value}
        onChange={(e) => setter(e.target.value)}
        disabled={isFetching}
        className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white text-[#0B1F4B]"
      >
        <option value="">-- Pilih Pereviu Internal Bebas CoI --</option>
        {eligible.map((r) => {
          const alreadyPickedElsewhere = otherSelected.includes(r.id);
          return (
            <option key={r.id} value={r.id} disabled={alreadyPickedElsewhere}>
              {r.namaLengkap} ({r.nip} • {r.prodi || '-'})
              {alreadyPickedElsewhere ? ' [Sudah dipilih di slot lain]' : ''}
            </option>
          );
        })}
        {excluded.length > 0 && (
          <optgroup label="Dikecualikan Otomatis (CoI / Status Nonaktif)">
            {excluded.map((ex) => (
              <option key={ex.id} value={ex.id} disabled>
                ⛔ {ex.namaLengkap} — {ex.exclusionReasons[0]}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0B1F4B]/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white rounded-xl max-w-2xl w-full border border-[#E2E8F0] shadow-2xl my-8 overflow-hidden">
        <div className="h-[2px] w-full bg-gradient-to-r from-[#0B1F4B] via-[#C8962E] to-[#1D5FD6]" />
        <div className="p-6">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#1D5FD6]" />
              <div>
                <h3 className="text-base font-bold text-[#0B1F4B]">
                  Persetujuan &amp; Penunjukan Tepat 3 Pereviu Internal
                </h3>
                <p className="text-[11px] text-slate-500">
                  SOP 28/PS/09/2026 &amp; CoI Guard • SLA Penilaian Reviu 10 Hari
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-slate-400 hover:text-[#0B1F4B] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMessage && (
            <div className="mt-3 p-3 bg-[#FFF1F2] border border-[#FECDD3] rounded-lg text-xs text-[#BE123C] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="mt-4 p-3.5 bg-[#F4F7FB] border border-[#E2E8F0] rounded-xl text-xs space-y-1">
            <span className="font-mono text-[11px] font-semibold text-[#1D5FD6]">
              {proposal.nomorProposal || proposal.id}
            </span>
            <p className="font-semibold text-[#0B1F4B]">{proposal.judul}</p>
            <p className="text-[11px] text-slate-500">
              Pemohon: <strong>{proposal.pemohon?.namaLengkap || '-'}</strong> • {proposal.prodi}
            </p>
          </div>

          {excluded.length > 0 && (
            <div className="mt-3 p-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[11px] text-[#92400E] space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>
                  {excluded.length} dosen dikecualikan otomatis oleh CoI / Status Filter:
                </span>
              </p>
              {excluded.map((ex) => (
                <p key={ex.id} className="pl-5">
                  • <strong>{ex.namaLengkap}</strong>: {ex.exclusionReasons.join('; ')}
                </p>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center gap-2 border-b border-[#E2E8F0] pb-2 text-xs">
            <button
              type="button"
              onClick={() => setShowRejectMode(false)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                !showRejectMode
                  ? 'bg-[#0B1F4B] text-white'
                  : 'text-slate-600 hover:bg-[#F4F7FB]'
              }`}
            >
              Setujui &amp; Tunjuk 3 Pereviu
            </button>
            <button
              type="button"
              onClick={() => setShowRejectMode(true)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                showRejectMode
                  ? 'bg-[#BE123C] text-white'
                  : 'text-slate-600 hover:bg-[#F4F7FB]'
              }`}
            >
              Tolak Proposal
            </button>
          </div>

          {!showRejectMode ? (
            <form className="mt-4 space-y-3.5" onSubmit={handleAssignSubmit}>
              {renderSlotSelect('Pereviu Internal 1 (Wajib)', slot1, setSlot1, [slot2, slot3])}
              {renderSlotSelect('Pereviu Internal 2 (Wajib)', slot2, setSlot2, [slot1, slot3])}
              {renderSlotSelect('Pereviu Internal 3 (Wajib)', slot3, setSlot3, [slot1, slot2])}

              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Nomor SK Penunjukan Pereviu
                </label>
                <input
                  type="text"
                  className="w-full text-xs font-mono rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  value={skPenunjukan}
                  onChange={(e) => setSkPenunjukan(e.target.value)}
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500">
                  Terpilih:{' '}
                  <strong className={hasExactThree ? 'text-[#0F766E]' : 'text-[#BE123C]'}>
                    {new Set(selectedIds).size} / 3 pereviu unik
                  </strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isLoading}
                    className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 hover:bg-[#F4F7FB] cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isLoading || !hasExactThree || isFetching}
                    className="px-4 py-2 rounded-lg bg-[#0B1F4B] hover:bg-[#1D5FD6] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{isLoading ? 'Menugaskan...' : 'Tugaskan 3 Pereviu'}</span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form className="mt-4 space-y-3.5" onSubmit={handleRejectProposal}>
              <div>
                <label className="block text-xs font-semibold text-[#0B1F4B] mb-1">
                  Alasan Penolakan Proposal *
                </label>
                <textarea
                  rows={3}
                  required
                  className="w-full text-xs rounded-lg border border-[#E2E8F0] py-2 px-3 bg-white"
                  placeholder="Jelaskan alasan penolakan proposal oleh Kapus PPM..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-[#E2E8F0] text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 rounded-lg bg-[#BE123C] hover:bg-[#9F1239] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isLoading ? 'Memproses...' : 'Tolak Proposal'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
