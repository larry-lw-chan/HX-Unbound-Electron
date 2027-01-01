// Shared DTOs for the Check for Updates action: release text and the approved release pages to open.

export interface ReleaseLink {
  label: string;
  url: string;
}

export interface ReleaseInfo {
  version: string;
  title: string;
  body: string;
  links: ReleaseLink[];
  checkedAt: number;
}

export interface UpdateCheckResult {
  current: string;
  available: boolean;
  text: string;
  detail: string;
  pages: ReleaseLink[];
  error?: string;
}
