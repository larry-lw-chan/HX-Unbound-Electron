import { useCallback, useState } from 'react';

// Inline rename state for a preset or snapshot. The caller sends the final value to the host.
export function useRename({ask, limit = 64} = {}) {
  const [editing, setEditing] = useState(null);
  const begin = useCallback((kind, index, value) => setEditing({kind, index, value: String(value || '')}), []);
  const change = useCallback(value => setEditing(old => old ? {...old, value: [...String(value)].slice(0, limit).join('')} : old), [limit]);
  const cancel = useCallback(() => setEditing(null), []);
  const commit = useCallback(() => {
    const next = editing;
    setEditing(null);
    if (!next || !String(next.value).trim()) return;
    ask?.(next.kind === 'preset' ? 'rename' : 'snapshotRename', {index: next.index, name: String(next.value).trim()});
  }, [editing, ask]);
  return {editing, begin, change, cancel, commit};
}
