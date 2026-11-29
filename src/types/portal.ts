export type PortalRoleMode = 'GUEST' | 'TARUNA' | 'DOSEN' | 'REVIEWER' | 'ADMIN';
export type SchemeCode = 'PKM-KC' | 'PKM-RE' | 'PKM-PI' | 'PKM-K';
export type ProposalStatusLabel = 'Disetujui' | 'Menunggu Verifikasi' | 'Perlu Revisi';

export interface PortalUserDto {
  id: string;
  nip_npm: string;
  nama_lengkap: string;
  gelar: string | null;
  prodi: string | null;
  roles: string[];
  active_role: string;
}

export interface PkmSchemeItem {
  code: SchemeCode;
  title: string;
  focus: string;
  registeredTeams: number;
  maxTeams: number;
}

export interface TimelinePhase {
  step: string;
  title: string;
  period: string;
  description: string;
  status: 'Selesai' | 'Berlangsung' | 'Akan Datang';
}

export interface GuideDocument {
  id: string;
  code: string;
  title: string;
  meta: string;
  href: string;
  filename: string;
}

export interface WorkspaceProposalRow {
  id: string;
  code: string;
  scheme: SchemeCode;
  title: string;
  teamLead: string;
  prodi: string;
  supervisor: string;
  status: ProposalStatusLabel;
  assignedToRole: PortalRoleMode[];
}
