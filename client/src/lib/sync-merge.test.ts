import { describe, expect, it } from 'vitest';

import { type Recurrence } from './recurrence';
import { rowToTask, taskToRow } from './sync';
import { LOCAL_ONLY_FIELDS, mergeTasks } from './sync-merge';
import { type Task, withMonotonicStamps } from './tasks';
import { applySpread, setNudge, setSequence } from './today';

// createdAt defaults to 0 so merged sorts deterministically by id (the tiebreak),
// which keeps the id-order assertions below stable. Override createdAt when a test
// is specifically about createdAt ordering.
function task(id: string, updatedAt: number, extra: Partial<Task> = {}): Task {
  return { id, title: id, done: false, createdAt: 0, updatedAt, ...extra };
}

const ids = (ts: Task[]) => ts.map((t) => t.id);

describe('mergeTasks', () => {
  it('two empty sides merge to nothing', () => {
    expect(mergeTasks([], [])).toEqual({ merged: [], toPush: [] });
  });

  it('local-only tasks are kept and pushed (the first-sign-in migration)', () => {
    const local = [task('b', 1), task('a', 1)];
    const res = mergeTasks(local, []);
    expect(ids(res.merged)).toEqual(['a', 'b']);
    expect(ids(res.toPush)).toEqual(['a', 'b']);
  });

  it('remote-only tasks are pulled down and never pushed back', () => {
    const res = mergeTasks([], [task('a', 1), task('b', 1)]);
    expect(ids(res.merged)).toEqual(['a', 'b']);
    expect(res.toPush).toEqual([]);
  });

  it('when local is newer it wins and is pushed', () => {
    const res = mergeTasks([task('x', 20, { title: 'local' })], [task('x', 10, { title: 'remote' })]);
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].title).toBe('local');
    expect(ids(res.toPush)).toEqual(['x']);
  });

  it('when remote is newer it wins and nothing is pushed', () => {
    const res = mergeTasks([task('x', 10, { title: 'local' })], [task('x', 20, { title: 'remote' })]);
    expect(res.merged[0].title).toBe('remote');
    expect(res.toPush).toEqual([]);
  });

  it('a tie adopts remote and pushes nothing (already in sync)', () => {
    const res = mergeTasks([task('x', 15, { title: 'local' })], [task('x', 15, { title: 'remote' })]);
    expect(res.merged[0].title).toBe('remote');
    expect(res.toPush).toEqual([]);
  });

  it('a local delete (newer tombstone) wins over a live remote and is pushed', () => {
    const res = mergeTasks([task('x', 200, { deletedAt: 200 })], [task('x', 100)]);
    expect(res.merged[0].deletedAt).toBe(200);
    expect(ids(res.toPush)).toEqual(['x']);
  });

  it('a remote delete (newer tombstone) wins over a live local and is not pushed', () => {
    const res = mergeTasks([task('x', 100)], [task('x', 200, { deletedAt: 200 })]);
    expect(res.merged[0].deletedAt).toBe(200);
    expect(res.toPush).toEqual([]);
  });

  it('partitions a mixed set correctly', () => {
    const local = [
      task('localonly', 1),
      task('localnewer', 20),
      task('remotenewer', 10),
      task('tie', 15),
    ];
    const remote = [
      task('remoteonly', 2),
      task('localnewer', 10),
      task('remotenewer', 20),
      task('tie', 15),
    ];
    const res = mergeTasks(local, remote);
    expect(ids(res.merged)).toEqual(['localnewer', 'localonly', 'remotenewer', 'remoteonly', 'tie']);
    expect(ids(res.toPush)).toEqual(['localnewer', 'localonly']);
  });

  it('sorts merged by createdAt, then id', () => {
    const local = [task('z', 1, { createdAt: 100 }), task('a', 1, { createdAt: 300 })];
    const remote = [task('m', 1, { createdAt: 200 })];
    expect(ids(mergeTasks(local, remote).merged)).toEqual(['z', 'm', 'a']);
  });

  it('unions completedDates so an offline recurring tick survives a remote-newer edit', () => {
    const local = [task('r', 10, { completedDates: ['2026-06-25'] })];
    const remote = [task('r', 20, { title: 'edited', completedDates: [] })];
    const res = mergeTasks(local, remote);
    expect(res.merged[0].title).toBe('edited'); // remote won LWW
    expect(res.merged[0].completedDates).toEqual(['2026-06-25']); // but the tick is never erased
    expect(ids(res.toPush)).toEqual(['r']); // and pushed so the server converges to the union
  });

  it('keeps the max slices.done across a conflict (progress is monotonic)', () => {
    const local = [task('s', 10, { slices: { total: 5, done: 3 } })];
    const remote = [task('s', 20, { slices: { total: 5, done: 1 } })];
    const res = mergeTasks(local, remote);
    expect(res.merged[0].slices).toEqual({ total: 5, done: 3 });
    expect(ids(res.toPush)).toEqual(['s']); // progress grew beyond remote, so push
  });

  // R11 (2026-10-18): the merge kept the higher count but the winner's done, so a task finished on one side and
  // edited on the other before it pulled came out at every part ticked and open, where a tap does nothing.
  describe('a task in parts whose parts are all ticked after the merge is done (R11)', () => {
    it('finished elsewhere (an agent, another phone), edited here before the pull: done, dated to the finish, pushed', () => {
      const local = [task('s', 20, { title: 'renamed here', slices: { total: 5, done: 4 } })];
      const remote = [task('s', 15, { done: true, completedAt: 15, slices: { total: 5, done: 5 } })];
      const res = mergeTasks(local, remote);
      expect(res.merged[0]).toMatchObject({ title: 'renamed here', slices: { total: 5, done: 5 }, done: true, completedAt: 15 });
      expect(ids(res.toPush)).toEqual(['s']);
    });

    it('finished here offline, edited elsewhere since: done, dated to this finish, and pushed so the server learns it', () => {
      const local = [task('s', 12, { done: true, completedAt: 12, slices: { total: 3, done: 3 } })];
      const remote = [task('s', 20, { title: 'edited there', slices: { total: 3, done: 2 } })];
      const res = mergeTasks(local, remote);
      expect(res.merged[0]).toMatchObject({ title: 'edited there', slices: { total: 3, done: 3 }, done: true, completedAt: 12 });
      expect(ids(res.toPush)).toEqual(['s']);
    });

    it('a row left at every part ticked and open on both sides, with no finish time, is closed at the newer edit', () => {
      const res = mergeTasks([task('s', 10, { slices: { total: 2, done: 2 } })], [task('s', 20, { slices: { total: 2, done: 2 } })]);
      expect(res.merged[0]).toMatchObject({ done: true, completedAt: 20 });
      expect(ids(res.toPush)).toEqual(['s']); // the server still has it open, so it is told
    });

    it('parts not all ticked stay open, and a task done on both sides pushes nothing (the steady state)', () => {
      const open = mergeTasks([task('s', 10, { slices: { total: 5, done: 3 } })], [task('s', 20, { slices: { total: 5, done: 1 } })]);
      expect(open.merged[0].done).toBe(false);
      expect(open.merged[0]).not.toHaveProperty('completedAt');
      const both = { done: true, completedAt: 9, slices: { total: 4, done: 4 } };
      expect(mergeTasks([task('s', 9, both)], [task('s', 9, both)]).toPush).toEqual([]);
    });

    it('never closes a repeating task or touches a tombstone, whatever its parts say', () => {
      const rep = { recurrence: { kind: 'daily' as const }, slices: { total: 2, done: 2 } };
      expect(mergeTasks([task('r', 10, rep)], [task('r', 20, { ...rep, slices: { total: 2, done: 1 } })]).merged[0].done).toBe(false);
      const gone = mergeTasks([task('g', 10, { slices: { total: 2, done: 2 } })], [task('g', 20, { deletedAt: 20, slices: { total: 2, done: 1 } })]);
      expect(gone.merged[0]).toMatchObject({ deletedAt: 20, done: false });
      expect(gone.toPush).toHaveLength(1); // the higher count still pushes, as it always did
    });
  });

  it('a corrupt remote row with a non-finite updatedAt loses to the good local copy', () => {
    // A NaN updatedAt (an unparseable remote timestamp) would make every `>` comparison false and
    // silently adopt the corrupt row, pinning the task to it. Treating non-finite as -Infinity makes
    // the good local copy win instead. NaN is the realistic value Date.parse returns on a bad string.
    const local = [task('x', 50, { title: 'good local' })];
    const remote = [task('x', NaN, { title: 'corrupt remote' })];
    const res = mergeTasks(local, remote);
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].title).toBe('good local'); // the corrupt row did NOT win
    expect(ids(res.toPush)).toEqual(['x']); // local won, so push so the server is corrected
  });

  // 2026-10-04: only manualOrder was carried, so the second sync after Make it tiny (a timestamp TIE) wiped
  // openParent and ticking the tiny step then COMPLETED the real task; a reminder lost its id and fired on a
  // finished task; a broken-down step lost decompositionId and stopped reporting its outcome.
  it('carries every local-only field when the remote copy wins on a tie (the second sync)', () => {
    const local = [
      task('real', 10, { silentParent: true, openParent: true }),
      task('pebble', 10, { parentId: 'real', parentTitle: 'Clean the garage', decompositionId: 'd1', decompositionSteps: 3, nudgeAt: 99, nudgeId: 'n1', suggestBreakdown: true, combinedFrom: [{ id: 'a', title: 'A' }] }),
    ];
    // What the server sends back: the same rows, without any field it has no column for.
    const remote = local.map((t) => rowToTask(taskToRow(t, 'u')));
    const res = mergeTasks(local, remote);
    expect(res.merged.find((t) => t.id === 'real')?.openParent).toBe(true);
    const pebble = res.merged.find((t) => t.id === 'pebble');
    expect(pebble).toMatchObject({ parentTitle: 'Clean the garage', decompositionId: 'd1', decompositionSteps: 3, nudgeAt: 99, nudgeId: 'n1', suggestBreakdown: true });
    expect(pebble?.combinedFrom).toEqual([{ id: 'a', title: 'A' }]);
    expect(res.toPush).toEqual([]); // local-only fields never make a push
  });

  // 2026-10-04: openParent, parentTitle and combinedFrom gained columns. A value held only locally on a TIE is
  // from before the column, so it is kept AND pushed: the first sync after the migration seeds the server.
  it('seeds the server with a pre-column tiny flag on a tie, then syncs it by plain last-write-wins', () => {
    const local = [task('real', 10, { silentParent: true, openParent: true }), task('peb', 10, { parentId: 'real', parentTitle: 'Clean the garage' })];
    const remote = [task('real', 10, { silentParent: true }), task('peb', 10, { parentId: 'real' })]; // the column is still null
    const res = mergeTasks(local, remote);
    expect(res.merged.find((t) => t.id === 'real')?.openParent).toBe(true);
    expect(res.merged.find((t) => t.id === 'peb')?.parentTitle).toBe('Clean the garage');
    expect(ids(res.toPush).sort()).toEqual(['peb', 'real']); // pushed, so the server learns it
    // Afterwards it is plain LWW: a newer remote's false (Break it down elsewhere) wins over a stale true.
    expect(mergeTasks([task('r', 10, { openParent: true })], [task('r', 20, { silentParent: true, openParent: false })]).merged[0].openParent).toBe(false);
    // And a tie where both sides agree pushes nothing.
    expect(mergeTasks([task('r', 10, { openParent: true })], [task('r', 10, { openParent: true })]).toPush).toEqual([]);
  });

  it('never invents a local-only key the local copy does not have', () => {
    const res = mergeTasks([task('x', 10)], [task('x', 20, { title: 'remote' })]);
    for (const key of LOCAL_ONLY_FIELDS) expect(res.merged[0]).not.toHaveProperty(key);
  });

  // The drift guard: every Task key is either synced (it survives taskToRow -> rowToTask) or listed as
  // local-only, never both and never neither. A new Task field fails this until it is placed.
  it('every Task field is either synced or carried as local-only', () => {
    const full: Required<Task> = {
      id: 'f', title: 'f', done: true, createdAt: 1, updatedAt: 2, deletedAt: 3, completedAt: 4, complexity: 5,
      due: '2026-10-04', recurrence: { kind: 'daily' }, completedDates: ['2026-10-04'], skippedDates: ['2026-10-03'],
      slices: { total: 2, done: 1 }, suggestBreakdown: true, decompositionId: 'd', decompositionSteps: 2, parentId: 'p',
      parentTitle: 'P', silentParent: true, openParent: true, combinedFrom: [{ id: 'c', title: 'C' }], nudgeAt: 6,
      nudgeId: 'n', pinnedAt: 7, manualOrder: 8, sharedRef: 'pair/row', big: true, leftOff: { text: 'l', writtenOn: '2026-10-04' },
    };
    const synced = new Set(Object.keys(rowToTask(taskToRow(full, 'u'))));
    const localOnly = new Set<string>(LOCAL_ONLY_FIELDS);
    for (const key of Object.keys(full)) {
      expect({ key, placed: synced.has(key) !== localOnly.has(key) }).toEqual({ key, placed: true });
    }
  });

  it('preserves local-only manualOrder when the remote row wins', () => {
    const local = [task('x', 10, { manualOrder: 2 })];
    const remote = [task('x', 20, { title: 'remote' })];
    const res = mergeTasks(local, remote);
    expect(res.merged[0].title).toBe('remote'); // remote won LWW
    expect(res.merged[0].manualOrder).toBe(2); // local-only field carried, not dropped
    expect(res.toPush).toEqual([]); // manualOrder is not synced, so nothing to push
  });

  describe('big (synced by LWW since the column landed, with the tie-seed migration)', () => {
    it('a big marked on another device arrives (remote newer carries big down, no push)', () => {
      const res = mergeTasks([task('x', 10)], [task('x', 20, { big: true })]);
      expect(res.merged[0].big).toBe(true);
      expect(res.toPush).toEqual([]);
    });

    it('a big marked locally (newer) wins and is pushed', () => {
      const res = mergeTasks([task('x', 20, { big: true })], [task('x', 10)]);
      expect(res.merged[0].big).toBe(true);
      expect(ids(res.toPush)).toEqual(['x']);
    });

    it('a NEWER remote clear beats a stale local big (no resurrection)', () => {
      // Device B unmarked big (bumping updatedAt); device A still holds the old mark. The clear wins.
      const res = mergeTasks([task('x', 10, { big: true })], [task('x', 20)]);
      expect(res.merged[0].big).toBeUndefined();
      expect(res.toPush).toEqual([]);
    });

    it('a TIE seeds a pre-column local big into the column and pushes it (the migration sync)', () => {
      // Before the column existed, big lived on-device only, so a synced row holds big locally while
      // the server row (same updatedAt) has none. The first sync must seed, never erase.
      const res = mergeTasks([task('x', 15, { big: true })], [task('x', 15)]);
      expect(res.merged[0].big).toBe(true);
      expect(ids(res.toPush)).toEqual(['x']);
    });

    it('a tie where only the remote holds big keeps it and pushes nothing', () => {
      const res = mergeTasks([task('x', 15)], [task('x', 15, { big: true })]);
      expect(res.merged[0].big).toBe(true);
      expect(res.toPush).toEqual([]);
    });

    it('a tie where BOTH sides hold big stays big and pushes nothing (the converged steady state)', () => {
      // After the migration every marked task lives in this state on every sync forever; if this ever
      // pushed, each sync would re-upsert every big task in an endless write loop.
      const res = mergeTasks([task('x', 15, { big: true })], [task('x', 15, { big: true })]);
      expect(res.merged[0].big).toBe(true);
      expect(res.toPush).toEqual([]);
    });

    it('a NEWER local clear beats a stale remote big and is pushed (the clear propagates)', () => {
      const res = mergeTasks([task('x', 20)], [task('x', 10, { big: true })]);
      expect(res.merged[0].big).toBeUndefined();
      expect(ids(res.toPush)).toEqual(['x']);
    });

    it('two corrupt (non-finite) stamps never fake a tie-seed', () => {
      // rank() maps both to -Infinity for LWW, but -Inf === -Inf is NOT a logical-version tie;
      // the seed requires finite equality, so corrupt rows cannot smuggle a big in.
      const res = mergeTasks([task('x', NaN, { big: true })], [task('x', NaN)]);
      expect(res.merged[0].big).toBeUndefined();
    });

    it('a tie-seed on a tombstone stays deleted (the seed can never un-delete)', () => {
      const res = mergeTasks([task('x', 15, { deletedAt: 15, big: true })], [task('x', 15, { deletedAt: 15 })]);
      expect(res.merged[0].deletedAt).toBe(15);
      expect(res.merged[0].big).toBe(true); // inert on a tombstone, but seeded consistently
      expect(ids(res.toPush)).toEqual(['x']);
    });
  });
});

// 2026-12-01: three writes stamped updatedAt on tasks nobody had edited: every reorder (setSequence), the tasks
// Lighten today keeps (applySpread) and Remind me (setNudge). Each made this phone's copy newer than the server's,
// so an edit made elsewhere (another device, or an assistant over MCP) that this phone had not pulled yet lost
// last-write-wins and was undone everywhere. None of them changes anything the server keeps, so none stamps now.
//
// Today's commit path when nothing arrived between the render and the tap: rebaseOnLatest hands the list back as
// it is, and writeTasks is the monotonic stamp plus the save (task-writes.test.ts runs the real pair).
const saveHere = (list: Task[], next: Task[]) => withMonotonicStamps(next, list);
const reorderHere = (list: Task[], order: string[]) => saveHere(list, setSequence(list, order));

// This phone last synced at 10. At 20 another device, or an assistant, changed 'x'. Before this phone pulls, its
// person acts on Today ('y' above 'x' in a reorder), and 'z', a task once ordered and since moved off Today, holds
// a stale slot.
const here = [task('x', 10, { createdAt: 1 }), task('y', 10, { createdAt: 2 }), task('z', 10, { createdAt: 3, manualOrder: 0 })];
const unchangedElsewhere = [task('y', 10, { createdAt: 2 }), task('z', 10, { createdAt: 3 })];
const tickedElsewhere = task('x', 20, { createdAt: 1, done: true, completedAt: 20 });

describe('a reorder never undoes an edit made elsewhere', () => {
  it('keeps every stamp as it was', () => {
    expect(reorderHere(here, ['y', 'x']).map((t) => t.updatedAt)).toEqual([10, 10, 10]);
  });

  it('a tick made elsewhere stays ticked, and this phone keeps its new order', () => {
    const res = mergeTasks(reorderHere(here, ['y', 'x']), [
      task('x', 20, { createdAt: 1, done: true, completedAt: 20 }),
      ...unchangedElsewhere,
    ]);
    const x = res.merged.find((t) => t.id === 'x')!;
    expect(x).toMatchObject({ done: true, completedAt: 20, manualOrder: 1 });
    expect(res.merged.find((t) => t.id === 'y')!.manualOrder).toBe(0);
    expect(res.merged.find((t) => t.id === 'z')).not.toHaveProperty('manualOrder');
    expect(res.toPush).toEqual([]); // an order is local-only, so a reorder has nothing to send
  });

  it('a removal made elsewhere stays removed', () => {
    const res = mergeTasks(reorderHere(here, ['y', 'x']), [task('x', 20, { createdAt: 1, deletedAt: 20 }), ...unchangedElsewhere]);
    expect(res.merged.find((t) => t.id === 'x')!.deletedAt).toBe(20);
    expect(res.toPush).toEqual([]);
  });

  it('a rename and a new day made elsewhere are kept', () => {
    const res = mergeTasks(reorderHere(here, ['y', 'x']), [
      task('x', 20, { createdAt: 1, title: 'renamed elsewhere', due: '2026-12-05' }),
      ...unchangedElsewhere,
    ]);
    expect(res.merged.find((t) => t.id === 'x')).toMatchObject({ title: 'renamed elsewhere', due: '2026-12-05', manualOrder: 1 });
    expect(res.toPush).toEqual([]);
  });

  it('clearing a stale slot does not undo an edit either', () => {
    // 'z' is not in the new order, so the reorder only removes its old slot. It was ticked elsewhere meanwhile.
    const res = mergeTasks(reorderHere(here, ['y', 'x']), [
      task('x', 10, { createdAt: 1 }),
      task('y', 10, { createdAt: 2 }),
      task('z', 20, { createdAt: 3, done: true, completedAt: 20 }),
    ]);
    expect(res.merged.find((t) => t.id === 'z')).toMatchObject({ done: true, completedAt: 20 });
    expect(res.toPush).toEqual([]);
  });

  it('a repeat skipped for today elsewhere stays skipped', () => {
    const daily: Recurrence = { kind: 'daily' };
    const mine = [task('r', 10, { createdAt: 1, recurrence: daily }), task('y', 10, { createdAt: 2 })];
    const res = mergeTasks(reorderHere(mine, ['y', 'r']), [
      task('r', 20, { createdAt: 1, recurrence: daily, skippedDates: ['2026-12-01'] }),
      task('y', 10, { createdAt: 2 }),
    ]);
    expect(res.merged.find((t) => t.id === 'r')).toMatchObject({ skippedDates: ['2026-12-01'], manualOrder: 1 });
    expect(res.toPush).toEqual([]);
  });

  it('a pin moved elsewhere leaves exactly one pin', () => {
    // Elsewhere 'w' was pinned at 20, which unpinned 'x'. This phone still shows 'x' pinned when it reorders.
    const mine = [task('x', 10, { createdAt: 1, pinnedAt: 5 }), task('y', 10, { createdAt: 2 })];
    const res = mergeTasks(reorderHere(mine, ['x', 'y']), [
      task('x', 20, { createdAt: 1 }),
      task('y', 10, { createdAt: 2 }),
      task('w', 20, { createdAt: 3, pinnedAt: 20 }),
    ]);
    expect(res.merged.filter((t) => t.pinnedAt != null).map((t) => t.id)).toEqual(['w']);
    expect(res.toPush).toEqual([]);
  });

  it('an edit made here and not yet synced still wins after a reorder', () => {
    const mine = [task('x', 15, { createdAt: 1, title: 'renamed here' }), task('y', 10, { createdAt: 2 })];
    const res = mergeTasks(reorderHere(mine, ['y', 'x']), [task('x', 10, { createdAt: 1 }), task('y', 10, { createdAt: 2 })]);
    expect(res.merged.find((t) => t.id === 'x')).toMatchObject({ title: 'renamed here', updatedAt: 15, manualOrder: 1 });
    expect(ids(res.toPush)).toEqual(['x']);
  });

  it('a reorder made while the opening sync is in flight keeps the tick and takes the new order', () => {
    // Today merges the sync's result again with a fresh read of the store, which a drag made during the round trip
    // has changed (the sync effect in today.tsx). The new order is the drag's, not the slot the first merge carried.
    const remote = [tickedElsewhere, ...unchangedElsewhere];
    const pulled = mergeTasks(here, remote).merged;
    const settled = mergeTasks(reorderHere(here, ['y', 'x']), pulled).merged;
    expect(settled.find((t) => t.id === 'x')).toMatchObject({ done: true, completedAt: 20, manualOrder: 1 });
    expect(settled.find((t) => t.id === 'z')).not.toHaveProperty('manualOrder');
    expect(mergeTasks(settled, remote).toPush).toEqual([]);
  });
});

describe('Lighten today never undoes an edit made elsewhere on a task it keeps', () => {
  it('a task the spread keeps on Today keeps a tick made elsewhere', () => {
    const kept = saveHere(here, applySpread(here, new Map([['x', 0], ['y', 2]]), new Date(2026, 11, 1), 30));
    const res = mergeTasks(kept, [tickedElsewhere, ...unchangedElsewhere]);
    expect(res.merged.find((t) => t.id === 'x')).toMatchObject({ done: true, completedAt: 20 });
    // The task it moved is a real edit the person accepted, so it is newer and goes up.
    expect(ids(res.toPush)).toEqual(['y']);
  });
});

describe('Remind me never undoes an edit made elsewhere', () => {
  it('a reminder set on a task ticked elsewhere keeps the tick and the reminder fields, and sends nothing', () => {
    const res = mergeTasks(saveHere(here, setNudge(here, 'x', 5_000, 'n1')), [tickedElsewhere, ...unchangedElsewhere]);
    expect(res.merged.find((t) => t.id === 'x')).toMatchObject({ done: true, completedAt: 20, nudgeAt: 5_000, nudgeId: 'n1' });
    expect(res.toPush).toEqual([]);
  });
});
