import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { PdfBox, SavedSignature } from '../types/pdf';

export interface TextStripTarget {
  id: string;
  pageIndex: number;
  pdfRect: PdfBox;
  rawOrigins: Array<{ x: number; y: number }>;
  fontSize: number;
}

export interface OcrTextBox {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function ocrPageImage(imageBytes: Uint8Array): Promise<OcrTextBox[]> {
  if (!isTauriEnv() || imageBytes.length === 0) {
    return [];
  }
  return invoke<OcrTextBox[]>('ocr_page_image', imageBytes);
}

export async function stripPdfTextRegions(
  pdfBytes: Uint8Array,
  targets: TextStripTarget[],
): Promise<{ bytes: Uint8Array; strippedIds: string[] }> {
  if (!isTauriEnv() || targets.length === 0) {
    return { bytes: pdfBytes, strippedIds: [] };
  }
  const result = await invoke<{ bytes: number[]; strippedIds: string[] }>(
    'strip_pdf_text_regions',
    {
      pdfBytes: Array.from(pdfBytes),
      targets,
    },
  );
  return {
    bytes: new Uint8Array(result.bytes),
    strippedIds: result.strippedIds,
  };
}

const SIG_STORAGE_KEY = 'pagery.signatures.v1';

export function isTauriEnv(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>).__TAURI_INTERNALS__)
  );
}

export function basenameFromPath(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || 'document.pdf';
}

export async function readPdfFromPath(
  path: string,
): Promise<{ name: string; path: string; bytes: Uint8Array }> {
  const raw = await invoke<number[]>('read_pdf_file', { path });
  return {
    name: basenameFromPath(path),
    path,
    bytes: new Uint8Array(raw),
  };
}

export async function openPdfDialog(): Promise<{
  name: string;
  path: string | null;
  bytes: Uint8Array;
} | null> {
  if (isTauriEnv()) {
    const selected = await open({
      multiple: false,
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return readPdfFromPath(selected);
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const buf = await file.arrayBuffer();
      resolve({ name: file.name, path: null, bytes: new Uint8Array(buf) });
    };
    input.click();
  });
}

export async function openPngDialog(): Promise<string | null> {
  if (isTauriEnv()) {
    const selected = await open({
      multiple: false,
      filters: [{ name: 'PNG Images', extensions: ['png'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    const { readFile } = await import('@tauri-apps/plugin-fs');
    const bytes = await readFile(selected);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `data:image/png;base64,${btoa(binary)}`;
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,.png';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

export async function savePdfDialog(
  defaultName: string,
  bytes: Uint8Array,
  existingPath?: string | null,
): Promise<{ path: string | null; name: string; saved: boolean }> {
  if (isTauriEnv()) {
    const targetPath =
      existingPath ??
      (await save({
        defaultPath: defaultName,
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
      }));
    if (!targetPath) {
      return { path: null, name: defaultName, saved: false };
    }
    await invoke('write_pdf_file', {
      path: targetPath,
      data: Array.from(bytes),
    });
    return {
      path: targetPath,
      name: basenameFromPath(targetPath),
      saved: true,
    };
  }

  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { path: null, name: defaultName, saved: true };
}

export async function loadSavedSignatures(): Promise<SavedSignature[]> {
  if (isTauriEnv()) {
    return invoke<SavedSignature[]>('list_signatures');
  }
  try {
    const raw = localStorage.getItem(SIG_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedSignature[]) : [];
  } catch {
    return [];
  }
}

export async function persistSignature(
  signature: SavedSignature,
): Promise<SavedSignature[]> {
  if (isTauriEnv()) {
    return invoke<SavedSignature[]>('save_signature', { signature });
  }
  const existing = await loadSavedSignatures();
  const next = [signature, ...existing.filter((s) => s.id !== signature.id)];
  localStorage.setItem(SIG_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function removeSavedSignature(
  id: string,
): Promise<SavedSignature[]> {
  if (isTauriEnv()) {
    return invoke<SavedSignature[]>('delete_signature', { id });
  }
  const existing = await loadSavedSignatures();
  const next = existing.filter((s) => s.id !== id);
  localStorage.setItem(SIG_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  releaseNotes: string;
  hasUpdate: boolean;
  downloadUrl?: string | null;
  assetName?: string | null;
  assetSize?: number | null;
}

export type UpdateInstallStage = 'downloading' | 'installing' | 'restarting';

export interface UpdateProgress {
  stage: UpdateInstallStage;
  percent: number;
  stagePercent: number;
  downloadedBytes: number;
  totalBytes?: number | null;
}

const SKIPPED_VERSION_KEY = 'pagery.skippedUpdateVersion';

export function getSkippedUpdateVersion(): string | null {
  try {
    return localStorage.getItem(SKIPPED_VERSION_KEY);
  } catch {
    return null;
  }
}

export function setSkippedUpdateVersion(version: string | null): void {
  try {
    if (version) {
      localStorage.setItem(SKIPPED_VERSION_KEY, version);
    } else {
      localStorage.removeItem(SKIPPED_VERSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function checkForUpdates(): Promise<UpdateInfo | null> {
  if (!isTauriEnv()) return null;
  return invoke<UpdateInfo>('check_for_updates');
}

export async function downloadAndInstallUpdate(
  downloadUrl: string,
  expectedSize?: number | null,
): Promise<void> {
  if (!isTauriEnv()) return;
  await invoke('download_and_install_update', {
    downloadUrl,
    expectedSize: expectedSize ?? null,
  });
}

export async function openReleaseUrl(url: string): Promise<void> {
  if (isTauriEnv()) {
    await invoke('open_release_url', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
