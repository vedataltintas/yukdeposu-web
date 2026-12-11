export interface SubmittedDocumentFile {
  docId: string;
  docCode: string;
  docTitle: string;
  fileName: string;
  fileSizeKb: number;
  mimeType: string;
  previewDataUrl?: string;
  uploadedAt: string;
}

export interface DriverDocumentSubmission {
  uid: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: string;
  submittedAt: string;
  files: Record<string, SubmittedDocumentFile>;
}

const STORAGE_KEY = 'yukdeposu_driver_doc_submissions_v1';

export function loadAllDriverDocSubmissions(): Record<string, DriverDocumentSubmission> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DriverDocumentSubmission>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadUserDriverDocSubmission(uid: string): DriverDocumentSubmission | null {
  const all = loadAllDriverDocSubmissions();
  return all[uid] ?? null;
}

export function saveUserDriverDocSubmission(submission: DriverDocumentSubmission): void {
  const all = loadAllDriverDocSubmissions();
  all[submission.uid] = submission;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    window.dispatchEvent(new Event('driver-doc-submissions-updated'));
  } catch {
    // Fallback without image previews if localStorage quota is tight
    const slimFiles: Record<string, SubmittedDocumentFile> = {};
    for (const [k, f] of Object.entries(submission.files)) {
      slimFiles[k] = { ...f, previewDataUrl: undefined };
    }
    all[submission.uid] = { ...submission, files: slimFiles };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
      window.dispatchEvent(new Event('driver-doc-submissions-updated'));
    } catch {
      // ignore
    }
  }
}
