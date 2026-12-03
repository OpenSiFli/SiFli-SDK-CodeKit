import * as assert from 'assert';
import { describe, it } from 'mocha';
import { computeContentHash, isCodebaseIndexStale } from '../utils/codebaseIndexFreshnessUtils';

describe('codebaseIndexFreshnessUtils', () => {
  describe('computeContentHash', () => {
    it('returns the same hash for the same contents', () => {
      assert.strictEqual(computeContentHash(['a', 'b']), computeContentHash(['a', 'b']));
    });

    it('returns different hashes for different contents', () => {
      assert.notStrictEqual(computeContentHash(['a', 'b']), computeContentHash(['a', 'c']));
    });

    it('does not collide when the separator position moves', () => {
      assert.notStrictEqual(computeContentHash(['ab', 'c']), computeContentHash(['a', 'bc']));
    });

    it('treats missing contents as empty', () => {
      assert.strictEqual(computeContentHash([undefined, 'a']), computeContentHash(['', 'a']));
    });
  });

  describe('isCodebaseIndexStale', () => {
    it('is not stale when compile_commands.json does not exist yet', () => {
      assert.strictEqual(isCodebaseIndexStale({ indexMtimeMs: 100 }), false);
    });

    it('is not stale when the index is newer than compile_commands.json', () => {
      assert.strictEqual(isCodebaseIndexStale({ indexMtimeMs: 200, freshnessMarkerMtimeMs: 100 }), false);
      assert.strictEqual(isCodebaseIndexStale({ indexMtimeMs: 100, freshnessMarkerMtimeMs: 100 }), false);
    });

    it('is stale when compile_commands.json was rewritten and its content changed', () => {
      assert.strictEqual(
        isCodebaseIndexStale({
          indexMtimeMs: 100,
          freshnessMarkerMtimeMs: 200,
          currentMarkerHash: 'new',
          recordedMarkerHash: 'old',
        }),
        true
      );
    });

    it('is not stale when compile_commands.json was only rewritten with the same content', () => {
      assert.strictEqual(
        isCodebaseIndexStale({
          indexMtimeMs: 100,
          freshnessMarkerMtimeMs: 200,
          currentMarkerHash: 'same',
          recordedMarkerHash: 'same',
        }),
        false
      );
    });

    it('is stale when no baseline hash has been recorded yet', () => {
      assert.strictEqual(
        isCodebaseIndexStale({ indexMtimeMs: 100, freshnessMarkerMtimeMs: 200, currentMarkerHash: 'new' }),
        true
      );
    });

    it('is stale when the current hash cannot be computed', () => {
      assert.strictEqual(
        isCodebaseIndexStale({ indexMtimeMs: 100, freshnessMarkerMtimeMs: 200, recordedMarkerHash: 'old' }),
        true
      );
    });
  });
});
