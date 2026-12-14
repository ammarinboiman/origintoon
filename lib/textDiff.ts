/**
 * เทียบข้อความ "เดิม" กับ "ใหม่" ระดับบรรทัด แล้วย่อเป็นรายการจุดที่ต่าง (hunk) แบบกระชับ
 * ใช้ก่อนส่งให้ AI สรุป เพื่อส่งเฉพาะส่วนที่เปลี่ยน (ประหยัดโทเคน และ AI ไม่ต้องอ่านทั้งตอน)
 * ทำงานฝั่งเซิร์ฟเวอร์ ไม่เรียก AI
 */

export interface DiffHunk {
  /** เลขบรรทัดแรกที่ต่าง (นับจาก 1 ตามข้อความใหม่) */
  line: number;
  removed: string[];
  added: string[];
}

export interface DiffStats {
  oldChars: number;
  newChars: number;
  oldLines: number;
  newLines: number;
  addedLines: number;
  removedLines: number;
  hunkCount: number;
  /** จำนวนตัวอักษรที่ต่างโดยประมาณ (จากส่วนที่ไม่ตรงกัน) */
  changedChars: number;
  /** สัดส่วนที่เปลี่ยน 0-100 เทียบกับขนาดเดิม/ใหม่ที่ใหญ่กว่า */
  changedPercent: number;
  identical: boolean;
}

export interface TextDiff {
  stats: DiffStats;
  hunks: DiffHunk[];
}

const MAX_DP_CELLS = 4_000_000;

function splitLines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

/** หาส่วนที่ต่างภายในบรรทัดเดียว โดยตัดส่วนหัว/ท้ายที่เหมือนกันทิ้ง */
export function fragmentDiff(
  before: string,
  after: string
): { before: string; after: string; prefixLen: number } {
  let start = 0;
  const minLen = Math.min(before.length, after.length);
  while (start < minLen && before[start] === after[start]) start += 1;
  let endB = before.length;
  let endA = after.length;
  while (endB > start && endA > start && before[endB - 1] === after[endA - 1]) {
    endB -= 1;
    endA -= 1;
  }
  return {
    before: before.slice(start, endB),
    after: after.slice(start, endA),
    prefixLen: start,
  };
}

/** LCS ระดับบรรทัดบนช่วงกลางที่ต่างกัน (ถ้าใหญ่เกินไปจะถือว่าทั้งช่วงเปลี่ยน) */
function diffMiddle(a: string[], b: string[]): Array<["=" | "-" | "+", string]> {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((line) => ["+", line] as ["+", string]);
  if (m === 0) return a.map((line) => ["-", line] as ["-", string]);
  if (n * m > MAX_DP_CELLS) {
    return [
      ...a.map((line) => ["-", line] as ["-", string]),
      ...b.map((line) => ["+", line] as ["+", string]),
    ];
  }

  const width = m + 1;
  const table = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }

  const ops: Array<["=" | "-" | "+", string]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push(["=", a[i]]);
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      ops.push(["-", a[i]]);
      i += 1;
    } else {
      ops.push(["+", b[j]]);
      j += 1;
    }
  }
  while (i < n) ops.push(["-", a[i++]]);
  while (j < m) ops.push(["+", b[j++]]);
  return ops;
}

export function diffTexts(oldText: string, newText: string): TextDiff {
  const a = splitLines(oldText);
  const b = splitLines(newText);

  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const middleA = a.slice(prefix, a.length - suffix);
  const middleB = b.slice(prefix, b.length - suffix);
  const ops = diffMiddle(middleA, middleB);

  const hunks: DiffHunk[] = [];
  let newLine = prefix + 1;
  let current: DiffHunk | null = null;
  for (const [op, line] of ops) {
    if (op === "=") {
      if (current) {
        hunks.push(current);
        current = null;
      }
      newLine += 1;
      continue;
    }
    if (!current) current = { line: newLine, removed: [], added: [] };
    if (op === "-") {
      current.removed.push(line);
    } else {
      current.added.push(line);
      newLine += 1;
    }
  }
  if (current) hunks.push(current);

  let changedChars = 0;
  let addedLines = 0;
  let removedLines = 0;
  for (const hunk of hunks) {
    addedLines += hunk.added.length;
    removedLines += hunk.removed.length;
    const pairs = Math.min(hunk.removed.length, hunk.added.length);
    for (let k = 0; k < pairs; k += 1) {
      const frag = fragmentDiff(hunk.removed[k], hunk.added[k]);
      changedChars += Math.max(frag.before.length, frag.after.length);
    }
    for (let k = pairs; k < hunk.removed.length; k += 1) {
      changedChars += hunk.removed[k].length;
    }
    for (let k = pairs; k < hunk.added.length; k += 1) {
      changedChars += hunk.added[k].length;
    }
  }

  const base = Math.max(oldText.length, newText.length, 1);
  const identical =
    oldText.replace(/\r\n?/g, "\n").trim() ===
    newText.replace(/\r\n?/g, "\n").trim();

  return {
    stats: {
      oldChars: oldText.length,
      newChars: newText.length,
      oldLines: a.length,
      newLines: b.length,
      addedLines,
      removedLines,
      hunkCount: hunks.length,
      changedChars,
      changedPercent: Math.min(100, Math.round((changedChars / base) * 1000) / 10),
      identical,
    },
    hunks,
  };
}

function clip(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/**
 * แปลง hunk เป็นข้อความกระชับ (ใช้ส่งให้ AI / แสดงเป็นตัวอย่าง)
 * บรรทัดที่แก้เล็กน้อยจะโชว์เฉพาะส่วนที่ต่าง พร้อมบริบทสั้นๆ รอบข้าง
 */
export function renderHunks(hunks: DiffHunk[], maxChars = 18000): string {
  const out: string[] = [];
  let used = 0;
  let shown = 0;

  for (let h = 0; h < hunks.length; h += 1) {
    const hunk = hunks[h];
    const parts: string[] = [`[จุดที่ ${h + 1} • บรรทัด ${hunk.line}]`];
    const pairs = Math.min(hunk.removed.length, hunk.added.length);

    for (let k = 0; k < pairs; k += 1) {
      const oldLine = hunk.removed[k];
      const newLine = hunk.added[k];
      const frag = fragmentDiff(oldLine, newLine);
      const looksLikeSmallEdit =
        frag.before.length <= 200 &&
        frag.after.length <= 200 &&
        Math.max(oldLine.length, newLine.length) > 0 &&
        frag.before.length + frag.after.length <
          (oldLine.length + newLine.length) * 0.6;

      if (looksLikeSmallEdit) {
        const ctxStart = Math.max(0, frag.prefixLen - 15);
        const ctx = oldLine.slice(ctxStart, frag.prefixLen);
        parts.push(
          `แก้คำ: …${ctx}«${frag.before || "∅"}» → «${frag.after || "∅"}»`
        );
      } else {
        parts.push(`เดิม: ${clip(oldLine, 400)}`);
        parts.push(`ใหม่: ${clip(newLine, 400)}`);
      }
    }
    for (let k = pairs; k < hunk.removed.length; k += 1) {
      parts.push(`ลบออก: ${clip(hunk.removed[k], 400)}`);
    }
    for (let k = pairs; k < hunk.added.length; k += 1) {
      parts.push(`เพิ่มใหม่: ${clip(hunk.added[k], 400)}`);
    }

    const block = parts.join("\n");
    if (used + block.length > maxChars) {
      out.push(`[... ยังมีอีก ${hunks.length - shown} จุดที่ไม่ได้แสดง ...]`);
      break;
    }
    out.push(block);
    used += block.length + 1;
    shown += 1;
  }
  return out.join("\n\n");
}
