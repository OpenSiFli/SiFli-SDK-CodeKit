import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import { i18n } from '@/i18n';
import { onMessage, postMessage } from '@/services/vscodeBridge';
import { applyChoiceSelection } from '@/utils/menuconfigContentRows';
import type { KconfigChange, KconfigNode, KconfigSnapshot } from '@/types';

type KconfigTaskLevel = 'info' | 'warn' | 'error';

export interface KconfigTaskLog {
  ts: string;
  level: KconfigTaskLevel;
  message: string;
}

function flattenNodes(nodes: KconfigNode[], depth = 0): Array<KconfigNode & { depth: number }> {
  const result: Array<KconfigNode & { depth: number }> = [];
  for (const node of nodes) {
    result.push({ ...node, depth });
    result.push(...flattenNodes(node.children, depth + 1));
  }
  return result;
}

export const useKconfigStore = defineStore('kconfig', () => {
  const snapshot = ref<KconfigSnapshot | null>(null);
  const loading = ref(false);
  const previewing = ref(false);
  const saving = ref(false);
  const error = ref('');
  const logs = ref<KconfigTaskLog[]>([]);
  const changes = ref<Record<string, string>>({});
  const savedSnapshot = shallowRef<KconfigSnapshot | null>(null);
  let initialized = false;
  let latestSnapshotRequest = 0;

  const flatNodes = computed(() => (snapshot.value ? flattenNodes(snapshot.value.nodes) : []));
  const baseline = computed(() => {
    const values: Record<string, string> = {};
    for (const node of flattenNodes(savedSnapshot.value?.nodes ?? [])) {
      if (node.symbol) {
        values[node.symbol] = node.value;
      }
    }
    return values;
  });
  const changedCount = computed(() => Object.keys(changes.value).length);
  const dirty = computed(() => changedCount.value > 0);

  function initializeMessaging() {
    if (initialized) {
      return;
    }
    initialized = true;

    onMessage<{ requestId: number; snapshot: KconfigSnapshot }>('kconfigSnapshot', payload => {
      if (payload.requestId !== latestSnapshotRequest) {
        return;
      }
      snapshot.value = payload.snapshot;
      error.value = '';
      if (loading.value) {
        loading.value = false;
        savedSnapshot.value = payload.snapshot;
        if (dirty.value) {
          previewChanges();
        }
      } else {
        previewing.value = false;
      }
    });

    onMessage<{ requestId?: number; message: string }>('kconfigError', payload => {
      if (payload.requestId !== undefined) {
        if (payload.requestId !== latestSnapshotRequest) {
          return;
        }
        loading.value = false;
        previewing.value = false;
      }
      error.value = payload.message;
    });

    onMessage<{ taskId: string; title: string }>('kconfigTaskStarted', payload => {
      saving.value = true;
      logs.value = [
        {
          ts: new Date().toISOString(),
          level: 'info',
          message: payload.title,
        },
      ];
    });

    onMessage<{ level: KconfigTaskLevel; message: string }>('kconfigTaskLog', payload => {
      logs.value = [
        ...logs.value,
        {
          ts: new Date().toISOString(),
          level: payload.level,
          message: payload.message,
        },
      ];
    });

    onMessage<{ success: boolean; message?: string; snapshot?: KconfigSnapshot }>('kconfigTaskFinished', payload => {
      saving.value = false;
      if (payload.snapshot) {
        snapshot.value = payload.snapshot;
      }
      if (payload.success) {
        changes.value = {};
        if (payload.snapshot) {
          savedSnapshot.value = payload.snapshot;
        }
        error.value = '';
      } else {
        error.value = payload.message ?? i18n.global.t('menuconfig.errors.saveFailed');
      }
    });
  }

  function fetchSnapshot() {
    if (saving.value) {
      return;
    }
    initializeMessaging();
    loading.value = true;
    error.value = '';
    previewing.value = false;
    postMessage({ command: 'getKconfigSnapshot', requestId: ++latestSnapshotRequest });
  }

  function setChange(symbol: string, value: string) {
    if (!symbol || saving.value) {
      return;
    }
    changes.value = applyChoiceSelection(changes.value, flatNodes.value, symbol, value, baseline.value);
    if (loading.value) {
      // The refresh handler will preview these edits against the newly loaded configuration.
      return;
    }
    if (!dirty.value && savedSnapshot.value) {
      latestSnapshotRequest += 1;
      snapshot.value = savedSnapshot.value;
      previewing.value = false;
      error.value = '';
      return;
    }
    previewChanges();
  }

  function previewChanges() {
    initializeMessaging();
    previewing.value = true;
    error.value = '';
    postMessage({
      command: 'previewKconfigChanges',
      requestId: ++latestSnapshotRequest,
      changes: serializeChanges(),
    });
  }

  function saveChanges() {
    initializeMessaging();
    if (saving.value) {
      return;
    }
    latestSnapshotRequest += 1;
    loading.value = false;
    previewing.value = false;
    saving.value = true;
    error.value = '';
    postMessage({
      command: 'saveKconfigChanges',
      changes: serializeChanges(),
    });
  }

  function discardChanges() {
    changes.value = {};
    fetchSnapshot();
  }

  function openTerminalMenuconfig() {
    initializeMessaging();
    postMessage({ command: 'openTerminalMenuconfig' });
  }

  function serializeChanges(): KconfigChange[] {
    return Object.entries(changes.value).map(([symbol, value]) => ({ symbol, value }));
  }

  return {
    snapshot,
    flatNodes,
    loading,
    previewing,
    saving,
    error,
    logs,
    changes,
    changedCount,
    dirty,
    initializeMessaging,
    fetchSnapshot,
    setChange,
    saveChanges,
    discardChanges,
    openTerminalMenuconfig,
  };
});
