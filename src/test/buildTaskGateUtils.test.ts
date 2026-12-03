import * as assert from 'assert';
import { describe, it } from 'mocha';
import { shouldAutoGenerateCodebaseIndex, shouldSkipQueuedTask } from '../utils/buildTaskGateUtils';

describe('buildTaskGateUtils', () => {
  describe('shouldSkipQueuedTask', () => {
    it('skips when the previous build failed and skip is requested', () => {
      assert.strictEqual(shouldSkipQueuedTask(true, { taskName: 'SiFli: Build', status: 'failed' }), true);
    });

    it('runs when the previous build succeeded', () => {
      assert.strictEqual(shouldSkipQueuedTask(true, { taskName: 'SiFli: Build', status: 'succeeded' }), false);
    });

    it('runs when there is no finished build yet', () => {
      assert.strictEqual(shouldSkipQueuedTask(true, undefined), false);
    });

    it('runs when the task did not opt into skipping', () => {
      assert.strictEqual(shouldSkipQueuedTask(undefined, { status: 'failed' }), false);
      assert.strictEqual(shouldSkipQueuedTask(false, { status: 'failed' }), false);
    });
  });

  describe('shouldAutoGenerateCodebaseIndex', () => {
    const staleSnapshot = {
      shouldAutoGenerate: true,
      autoGenerateKey: 'stale:/ws:board:1000:1200',
      freshnessMarkerMtimeMs: 1200,
      hasPendingBuild: false,
    };

    it('generates for a stale index when no build is pending or failed', () => {
      assert.strictEqual(shouldAutoGenerateCodebaseIndex(staleSnapshot), true);
    });

    it('does not generate when the snapshot does not ask for it', () => {
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, shouldAutoGenerate: false }), false);
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, autoGenerateKey: undefined }), false);
    });

    it('does not generate while a build is queued or running', () => {
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, hasPendingBuild: true }), false);
    });

    it('does not generate right after a failed build', () => {
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, lastBuildFailedAt: 1200 }), false);
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, lastBuildFailedAt: 5000 }), false);
    });

    it('does not generate after a failed build when the marker is unknown', () => {
      assert.strictEqual(
        shouldAutoGenerateCodebaseIndex({
          ...staleSnapshot,
          freshnessMarkerMtimeMs: undefined,
          lastBuildFailedAt: 5000,
        }),
        false
      );
    });

    it('generates again once another build refreshed compile_commands.json', () => {
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, lastBuildFailedAt: 1000 }), true);
    });

    it('generates again after a later successful build clears the failure timestamp', () => {
      assert.strictEqual(shouldAutoGenerateCodebaseIndex({ ...staleSnapshot, lastBuildFailedAt: undefined }), true);
    });
  });
});
