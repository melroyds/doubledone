import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type Recurrence } from './recurrence';
import { mergeTasks } from './sync-merge';
import { rebaseOnLatest, type Task } from './tasks';
import { addTaskForDay, clearNudgeIfAny, editSeriesIn, removeSeriesIn, restoreSeriesIn, toggleIn, updateStoredTasks, writeTasks } from './task-writes';
import { setSequence } from './today';

// The seams are native (AsyncStorage, notifications), so they are mocked and the tests assert what reaches
// them: which list is saved and which nudge is cancelled. The Android widget is no longer told from here: it
// follows saveTasks' change notice (lib/storage, tested there), so the save IS what the widget is told.
const { cancelNudge, loadTasks, saveTasks } = vi.hoisted(() => ({
  cancelNudge: vi.fn(() => Promise.resolve()),
  loadTasks: vi.fn((): Promise<Task[]> => Promise.resolve([])),
  saveTasks: vi.fn((_tasks: Task[]) => Promise.resolve()),
}));
vi.mock('./reminders', () => ({ cancelNudge }));
vi.mock('./storage', () => ({ loadTasks, saveTasks }));

const day = new Date(2026, 8, 26);
const iso = '2026-09-26';
const daily: Recurrence = { kind: 'daily' };

function task(over: Partial<Task> & { id: string }): Task {
  return { title: over.id, done: false, createdAt: 1, updatedAt: 1, ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
  loadTasks.mockImplementation(() => Promise.resolve([]));
});

describe('clearNudgeIfAny', () => {
  it('leaves a task with no nudge alone and cancels nothing', () => {
    const plain = task({ id: 'a' });
    expect(clearNudgeIfAny(plain)).toBe(plain);
    expect(cancelNudge).not.toHaveBeenCalled();
  });

  it('cancels the scheduled nudge and strips both of its fields', () => {
    const out = clearNudgeIfAny(task({ id: 'a', nudgeId: 'n1', nudgeAt: 5 }));
    expect(cancelNudge).toHaveBeenCalledWith('n1');
    expect(out).not.toHaveProperty('nudgeId');
    expect(out).not.toHaveProperty('nudgeAt');
  });
});

// 2026-12-01: a reorder runs through Today's real commit, writeTasks(rebaseOnLatest(next, tasks, latest), latest),
// and must reach the save with no new stamp, or this phone's copy beats an edit made elsewhere that it has not
// pulled yet (sync-merge.test.ts has the merge side of this).
describe('a reorder through the real save', () => {
  const two = () => [task({ id: 'x', updatedAt: 10 }), task({ id: 'y', updatedAt: 10 })];

  it('saves the new order with every stamp as it was, so a tick made elsewhere wins the next sync', () => {
    const base = two();
    const saved = writeTasks(rebaseOnLatest(setSequence(base, ['y', 'x']), base, base), base);
    expect(saved.map((t) => [t.id, t.updatedAt, t.manualOrder])).toEqual([
      ['x', 10, 1],
      ['y', 10, 0],
    ]);
    expect(saveTasks).toHaveBeenCalledWith(saved);
    const res = mergeTasks(saved, [task({ id: 'x', updatedAt: 20, done: true, completedAt: 20 }), task({ id: 'y', updatedAt: 10 })]);
    expect(res.merged.find((t) => t.id === 'x')).toMatchObject({ done: true, manualOrder: 1 });
    expect(res.toPush).toEqual([]);
  });

  it('a rename saved earlier in the same tap keeps its stamp through the reorder', () => {
    // The held card saves its editor on blur and Move up runs in the same tap, so Today's tasks are a render behind.
    const base = two();
    const latest = [task({ id: 'x', title: 'renamed', updatedAt: 15 }), task({ id: 'y', updatedAt: 10 })];
    const saved = writeTasks(rebaseOnLatest(setSequence(base, ['x', 'y']), base, latest), latest);
    expect(saved.find((t) => t.id === 'x')).toMatchObject({ title: 'renamed', updatedAt: 15, manualOrder: 0 });
    const res = mergeTasks(saved, [task({ id: 'x', updatedAt: 10 }), task({ id: 'y', updatedAt: 10 })]);
    expect(res.toPush.map((t) => t.id)).toEqual(['x']);
  });

  it('a sync adopted between the render and the tap: the order lands on the pulled row without a stamp', () => {
    const base = two();
    const pulled = [task({ id: 'x', updatedAt: 20, done: true, completedAt: 20 }), task({ id: 'y', updatedAt: 10 })];
    const saved = writeTasks(rebaseOnLatest(setSequence(base, ['y', 'x']), base, pulled), pulled);
    expect(saved.find((t) => t.id === 'x')).toMatchObject({ done: true, completedAt: 20, updatedAt: 20, manualOrder: 1 });
    expect(mergeTasks(saved, pulled).toPush).toEqual([]);
  });
});

describe('writeTasks (Today commit)', () => {
  it('stamps against the previous list so a change never loses to a newer synced row', () => {
    const previous = [task({ id: 'a', updatedAt: 500 })];
    const next = [task({ id: 'a', title: 'renamed', updatedAt: 100 })];
    const out = writeTasks(next, previous, '2026-09-25');
    expect(out[0].updatedAt).toBe(501);
    expect(saveTasks).toHaveBeenCalledWith(out);
  });

  // One path to the widget, not two: a direct refresh from here as well as the save's notice rendered every
  // commit twice, the first time without the held task's seat (2026-11-10).
  it('leaves the widget to the save: it never refreshes the widget itself', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('./task-writes.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/from '\.\.\/widget\/update'/);
    expect(src).not.toMatch(/updateWidget\(/);
  });
});

describe('toggleIn', () => {
  it('ticks a repeat for that day only, and lets go of its nudge once done', () => {
    const out = toggleIn([task({ id: 'r', recurrence: daily, nudgeId: 'n1', nudgeAt: 5 }), task({ id: 'x' })], 'r', day);
    expect(out[0].completedDates).toEqual([iso]);
    expect(out[0].done).toBe(false);
    expect(out[0]).not.toHaveProperty('nudgeId');
    expect(cancelNudge).toHaveBeenCalledWith('n1');
    expect(out[1]).toEqual(task({ id: 'x' }));
  });

  it('unticking a repeat keeps any nudge it has', () => {
    const out = toggleIn([task({ id: 'r', recurrence: daily, completedDates: [iso], nudgeId: 'n1', nudgeAt: 5 })], 'r', day);
    expect(out[0].completedDates).toEqual([]);
    expect(out[0].nudgeId).toBe('n1');
    expect(cancelNudge).not.toHaveBeenCalled();
  });

  it('a one-off flips and records when it was finished, and clears that on untick', () => {
    const done = toggleIn([task({ id: 'o' })], 'o', day)[0];
    expect(done.done).toBe(true);
    expect(typeof done.completedAt).toBe('number');
    const undone = toggleIn([done], 'o', day)[0];
    expect(undone.done).toBe(false);
    expect(undone.completedAt).toBeNull();
  });
});

describe('the series handlers', () => {
  it('edit renames and re-cadences in place with a fresh stamp', () => {
    const weekly: Recurrence = { kind: 'weekly', weekdays: [4] };
    const out = editSeriesIn([task({ id: 'r', recurrence: daily }), task({ id: 'x' })], 'r', 'Bin night', weekly);
    expect(out[0]).toMatchObject({ title: 'Bin night', recurrence: weekly });
    expect(out[0].updatedAt).toBeGreaterThan(1);
    expect(out[1].updatedAt).toBe(1);
  });

  it('remove tombstones the series and cancels its nudge; restore clears the tombstone', () => {
    const removed = removeSeriesIn([task({ id: 'r', recurrence: daily, nudgeId: 'n1', nudgeAt: 5 })], 'r');
    expect(typeof removed[0].deletedAt).toBe('number');
    expect(removed[0]).not.toHaveProperty('nudgeId');
    expect(cancelNudge).toHaveBeenCalledWith('n1');
    const restored = restoreSeriesIn(removed, 'r');
    expect(restored[0].deletedAt).toBeNull();
    expect(restored[0].recurrence).toEqual(daily);
  });
});

describe('updateStoredTasks', () => {
  it('applies the change to what is STORED, not to what the screen was showing', async () => {
    // The screen's snapshot is stale: something wrote while it was open (a widget add).
    const onScreen = [task({ id: 'r', recurrence: daily })];
    const stored = [task({ id: 'r', recurrence: daily }), task({ id: 'widget-add' })];
    loadTasks.mockImplementation(() => Promise.resolve(stored));
    const out = await updateStoredTasks((ts) => toggleIn(ts, 'r', day), onScreen);
    expect(out.map((x) => x.id)).toEqual(['r', 'widget-add']);
    expect(out[0].completedDates).toEqual([iso]);
    expect(saveTasks).toHaveBeenCalledWith(out);
  });

  // #2: the Calendar's "Add for this day" wrote its own copy from when it opened, plus the new task, over the store,
  // so anything saved since (Today's resume sweep, a shared copy settling, a sync, another tab) was erased.
  it("the Calendar's add for a future day keeps everything saved since the Calendar opened", async () => {
    const openedWith = [task({ id: 'a' })];
    const savedSince = [task({ id: 'a', title: 'renamed on Today', updatedAt: 9 }), task({ id: 'from-sync' })];
    loadTasks.mockImplementation(() => Promise.resolve(savedSince));
    const added = task({ id: 'friday', due: '2026-10-02' });
    const out = await addTaskForDay(added, openedWith);
    expect(out.map((x) => x.id)).toEqual(['a', 'from-sync', 'friday']);
    expect(out[0].title).toBe('renamed on Today');
    expect(out[2].due).toBe('2026-10-02');
    expect(saveTasks).toHaveBeenCalledWith(out);
  });

  // The screen half of #2: a test of the helper passes even if the Calendar stops calling it, so the Calendar's own
  // source is held to the one write path (a review find, 2026-11-01).
  it('the Calendar adds through addTaskForDay and never writes the list itself', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../app/lookback.tsx', import.meta.url), 'utf8');
    expect(src).toContain('addTaskForDay(added, tasks)');
    expect(src).not.toContain('saveTasks(');
  });

  it('never writes a change onto an empty read while the screen still shows tasks', async () => {
    // loadTasks answers a failed read with [], and writing onto that would wipe the list.
    const onScreen = [task({ id: 'r', recurrence: daily }), task({ id: 'x' })];
    const out = await updateStoredTasks((ts) => removeSeriesIn(ts, 'r'), onScreen);
    expect(out.map((x) => x.id)).toEqual(['r', 'x']);
    expect(typeof out[0].deletedAt).toBe('number');
  });

  it('an empty read with an empty screen stays empty', async () => {
    const out = await updateStoredTasks((ts) => ts, []);
    expect(out).toEqual([]);
  });

  it('runs one write at a time, so a second quick tap builds on the first', async () => {
    let disk: Task[] = [task({ id: 'r', recurrence: daily })];
    loadTasks.mockImplementation(() => Promise.resolve(disk));
    saveTasks.mockImplementation((next: Task[]) => {
      disk = next;
      return Promise.resolve();
    });
    const first = updateStoredTasks((ts) => toggleIn(ts, 'r', day), disk);
    const second = updateStoredTasks((ts) => toggleIn(ts, 'r', day), disk);
    await first;
    const out = await second;
    expect(out[0].completedDates).toEqual([]); // ticked, then unticked: never two reads of the same list
    expect(saveTasks).toHaveBeenCalledTimes(2);
  });

  it('a failed write does not jam the ones after it', async () => {
    loadTasks.mockImplementationOnce(() => Promise.reject(new Error('disk')));
    await expect(updateStoredTasks((ts) => ts, [])).rejects.toThrow('disk');
    loadTasks.mockImplementation(() => Promise.resolve([task({ id: 'a' })]));
    const out = await updateStoredTasks((ts) => ts, []);
    expect(out.map((x) => x.id)).toEqual(['a']);
  });
});
