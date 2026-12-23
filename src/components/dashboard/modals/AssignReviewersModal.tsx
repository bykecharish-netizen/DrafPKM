'use client';

import React, { useState, useEffect } from 'react';
import { ShieldAlert, UserCheck, Users } from 'lucide-react';
import type { SopProposalItem } from '@/types/proposal';
import { apiUrl } from '@/lib/utils/basePath';
import {
  NB_BTN_DANGER,
  NB_BTN_PRIMARY,
  NB_BTN_SECONDARY,
  NB_INPUT_CLASS,
  NB_LABEL_CLASS,
  NeoBrutalAlert,
  NeoBrutalModal,
} from '@/components/dashboard/ui/NeoBrutalModal';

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
      <label className={NB_LABEL_CLASS}>{slotLabel} *</label>
      <select
        required
        value={value}
        onChange={(e) => setter(e.target.value)}
        disabled={isFetching}
        className={NB_INPUT_CLASS}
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
    <NeoBrutalModal
      isOpen={isOpen && Boolean(proposal)}
      onClose={onClose}
      title="Persetujuan & Penunjukan Tepat 3 Pereviu Internal"
      subtitle="SOP 28/PS/09/2026 & CoI Guard • SLA Penilaian Reviu 10 Hari"
      icon={<Users className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      {errorMessage && <NeoBrutalAlert tone="error">{errorMessage}</NeoBrutalAlert>}

      <div className="p-3.5 bg-[#FAF7F0] border-2 border-[#161615] rounded-lg text-xs space-y-1">
        <span className="font-mono text-[11px] font-bold text-[#161615]">
          {proposal.nomorProposal || proposal.id}
        </span>
        <p className="font-bold text-[#161615]">{proposal.judul}</p>
        <p className="text-[11px] text-[#4A4945]">
          Pemohon: <strong className="text-[#161615]">{proposal.pemohon?.namaLengkap || '-'}</strong> •{' '}
          {proposal.prodi}
        </p>
      </div>

      {excluded.length > 0 && (
        <div className="p-3 rounded-lg bg-[#FCE4E4] border-2 border-[#161615] text-[11px] text-[#991B1B] space-y-1">
          <p className="font-extrabold flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>
              {excluded.length} dosen dikecualikan otomatis oleh CoI / Status Filter:
            </span>
          </p>
          {excluded.map((ex) => (
            <p key={ex.id} className="pl-5 text-[#161615]">
              • <strong>{ex.namaLengkap}</strong>: {ex.exclusionReasons.join('; ')}
            </p>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 border-b-2 border-[#161615] pb-3 text-xs">
        <button
          type="button"
          onClick={() => setShowRejectMode(false)}
          className={`px-3 py-1.5 rounded-md border-2 border-[#161615] font-bold transition-all cursor-pointer ${
            !showRejectMode
              ? 'bg-[#F3B72B] text-[#161615] shadow-[2px_2px_0px_#161615]'
              : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
          }`}
        >
          Setujui &amp; Tunjuk 3 Pereviu
        </button>
        <button
          type="button"
          onClick={() => setShowRejectMode(true)}
          className={`px-3 py-1.5 rounded-md border-2 border-[#161615] font-bold transition-all cursor-pointer ${
            showRejectMode
              ? 'bg-[#FCE4E4] text-[#991B1B] shadow-[2px_2px_0px_#161615]'
              : 'bg-white text-[#4A4945] hover:bg-[#FAF7F0]'
          }`}
        >
          Tolak Proposal
        </button>
      </div>

      {!showRejectMode ? (
        <form className="space-y-3.5" onSubmit={handleAssignSubmit}>
          {renderSlotSelect('Pereviu Internal 1 (Wajib)', slot1, setSlot1, [slot2, slot3])}
          {renderSlotSelect('Pereviu Internal 2 (Wajib)', slot2, setSlot2, [slot1, slot3])}
          {renderSlotSelect('Pereviu Internal 3 (Wajib)', slot3, setSlot3, [slot1, slot2])}

          <div>
            <label className={NB_LABEL_CLASS}>Nomor SK Penunjukan Pereviu</label>
            <input
              type="text"
              className={`${NB_INPUT_CLASS} font-mono`}
              value={skPenunjukan}
              onChange={(e) => setSkPenunjukan(e.target.value)}
            />
          </div>

          <div className="pt-3 border-t-2 border-[#161615] flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-[11px] font-mono text-[#4A4945]">
              Terpilih:{' '}
              <strong
                className={`px-2 py-0.5 rounded border border-[#161615] ${
                  hasExactThree
                    ? 'bg-[#DCEEE2] text-[#14532D]'
                    : 'bg-[#FCE4E4] text-[#991B1B]'
                }`}
              >
                {new Set(selectedIds).size} / 3 pereviu unik
              </strong>
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isLoading}
                className={NB_BTN_SECONDARY}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isLoading || !hasExactThree || isFetching}
                className={`${NB_BTN_PRIMARY} inline-flex items-center gap-1.5`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{isLoading ? 'Menugaskan...' : 'Tugaskan 3 Pereviu'}</span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        <form className="space-y-3.5" onSubmit={handleRejectProposal}>
          <div>
            <label className={NB_LABEL_CLASS}>Alasan Penolakan Proposal *</label>
            <textarea
              rows={3}
              required
              className={NB_INPUT_CLASS}
              placeholder="Jelaskan alasan penolakan proposal oleh Kapus PPM..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <div className="pt-3 border-t-2 border-[#161615] flex justify-end gap-2.5">
            <button type="button" onClick={onClose} className={NB_BTN_SECONDARY}>
              Batal
            </button>
            <button type="submit" disabled={isLoading} className={NB_BTN_DANGER}>
              {isLoading ? 'Memproses...' : 'Tolak Proposal'}
            </button>
          </div>
        </form>
      )}
    </NeoBrutalModal>
  );
}
