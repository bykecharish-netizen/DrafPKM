export type KegiatanCode = 'PENELITIAN' | 'PENGABDIAN_MASYARAKAT';

export interface KegiatanSchemeItem {
  code: KegiatanCode;
  title: string;
  adminDocLabel: string;
  focus: string;
}

export interface TimelinePhase {
  step: string;
  title: string;
  sla: string;
  description: string;
  actors: string;
}

export interface GuideDocument {
  id: string;
  code: string;
  title: string;
  meta: string;
  href: string;
  filename: string;
}
