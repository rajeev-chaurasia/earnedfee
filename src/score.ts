export type Row = { id: string; task: string; score: number; solved: boolean };
export type Cut = { bill: number; reject: number };
export type Marks = { billed: number; wrongShare: number; solvedBilled: number; unclear: number };

// At or above `bill` is charged, below `reject` is left off, anything between waits for a person.
export function marks(rows: Row[], cut: Cut): Marks {
  const billed = rows.filter((r) => r.score >= cut.bill);
  const solved = rows.filter((r) => r.solved);
  return {
    billed: billed.length,
    wrongShare: billed.length ? billed.filter((r) => !r.solved).length / billed.length : 0,
    solvedBilled: solved.length ? billed.filter((r) => r.solved).length / solved.length : 0,
    unclear: rows.filter((r) => r.score < cut.bill && r.score >= cut.reject).length / rows.length,
  };
}

// Picked on practice chats only. The target sits a little inside the pass mark to leave room for new tasks.
export function chooseCut(rows: Row[], minSolvedBilled = 0.92): Cut {
  const scores = [...new Set(rows.map((r) => r.score))].sort((x, y) => x - y);
  let bill = 0, best = Infinity;
  for (const s of scores) {
    const m = marks(rows, { bill: s, reject: s });
    if (m.solvedBilled >= minSolvedBilled && m.wrongShare < best) { best = m.wrongShare; bill = s; }
  }
  // 40 is where the reviewers' own scale stops meaning "real doubt" and starts meaning "probably wrong".
  const reject = Math.min(bill, 40);
  return { bill, reject };
}

// Repeats of one task are not independent, so whole tasks are resampled.
export function range(rows: Row[], cut: Cut, key: "wrongShare" | "solvedBilled" | "unclear", rounds = 2000): [number, number] {
  const byTask = Object.values(Object.groupBy(rows, (r) => r.task)) as Row[][];
  let s = 7;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const out = Array.from({ length: rounds }, () =>
    marks(byTask.flatMap(() => byTask[Math.floor(next() * byTask.length)]), cut)[key]).sort((x, y) => x - y);
  return [out[Math.floor(rounds * 0.025)], out[Math.floor(rounds * 0.975)]];
}
