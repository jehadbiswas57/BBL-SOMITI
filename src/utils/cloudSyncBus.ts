/**
 * Lightweight zero-dependency event bus bridging local services and cloudSyncService
 * to prevent circular imports and infinite snapshot loops.
 */

let applyingRemoteSnapshot = false;

export function isApplyingRemoteSync(): boolean {
  return applyingRemoteSnapshot;
}

export function runWithRemoteSyncLock(fn: () => void): void {
  applyingRemoteSnapshot = true;
  try {
    fn();
  } finally {
    applyingRemoteSnapshot = false;
  }
}

export function emitLocalStorageMutation(storageKey: string): void {
  if (applyingRemoteSnapshot || typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ key: string }>('bbl_local_storage_mutated', {
      detail: { key: storageKey },
    })
  );
}

export function emitCloudSyncApplied(updatedKeys: string[]): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<{ keys: string[] }>('bbl_cloud_sync_updated', {
      detail: { keys: updatedKeys },
    })
  );
}
