import { normalizeSpokenJapanese } from "./speaking-match";

export type Cue = { start: number; end: number; speaker: string; ja: string; vi: string };
export type Lesson = {
  id: string; group: string; groupLabel?: string; title: string; filename: string; audio: string;
  source: string; note?: string; cues: Cue[];
};

const ruby = /([一-龯々ヶヵ]+)\(([ぁ-ゖァ-ヺー]+)\)/gu;

export function japaneseSegments(text: string) {
  const segments: { text: string; reading?: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(ruby)) {
    if (match.index > start) segments.push({ text: text.slice(start, match.index) });
    segments.push({ text: match[1], reading: match[2] });
    start = match.index + match[0].length;
  }
  if (start < text.length) segments.push({ text: text.slice(start) });
  return segments;
}

export function plainJapanese(text: string) {
  return text.replace(ruby, "$1");
}

export function normalizedJapanese(text: string) {
  return normalizeSpokenJapanese(plainJapanese(text));
}

export type Correction = {
  start: number;
  end: number;
  expected: string;
  kind: "missing" | "extra" | "wrong";
};

// Keep UTF-16 offsets for textarea selections, including punctuation and composed kana.
function inputCharacters(input: string) {
  const chars: { key: string; start: number; end: number }[] = [];
  const masked = input.replace(ruby, (match, kanji) => kanji.padEnd(match.length));
  for (const match of masked.matchAll(/.\p{M}*[\uFF9E\uFF9F]?/gu)) {
    const start = match.index;
    for (const key of normalizeSpokenJapanese(match[0])) {
      chars.push({ key, start, end: start + match[0].length });
    }
  }
  return chars;
}

type Step = {
  cost: number;
  matches: number;
  previous?: Step;
  kind?: Correction["kind"] | "same";
  expected?: string;
};

function better(a: Step, b: Step) {
  if (a.cost !== b.cost) return a.cost < b.cost ? a : b;
  return a.matches >= b.matches ? a : b;
}

function edit(previous: Step, kind: Correction["kind"], expected = ""): Step {
  return { previous, kind, expected, cost: previous.cost + 1, matches: previous.matches };
}

// Keep あの人, じゃあ and long vowels inside words. Two cues also contain
// an unpunctuated pause immediately after the topic particle は.
const hesitation = /(?:^|(?<=[\s、。！？「,!?]))(?:え[ーえ]*っ?と|え[ーえぇ]+|あ[ーあぁ]+|あのー+|う[ーぅ]+ん|んー+|へ[えぇー]+|(?:あの|まあ|あっ?|えっ?)(?=[、。！？,\s!?]))|(?<=は)(?:えー+っ?と?|うー+ん)/gu;

function maskHesitations(text: string) {
  const masked = text.replace(hesitation, value => " ".repeat(value.length));
  return masked !== text && normalizedJapanese(masked) ? masked : text;
}

// A response consisting entirely of an interjection still needs an answer,
// but the exact notation for a lengthened vowel can vary.
function shortResponse(text: string) {
  const kana = normalizedJapanese(text);
  if (/^へ[ーえぇ]+$/.test(kana)) return "へえ";
  if (/^え[ーえぇ]+$/.test(kana)) return "ええ";
  if (/^う[ーぅ]*ん$/.test(kana)) return "うん";
  return null;
}

export function compareJapanese(input: string, answer: string) {
  const response = shortResponse(answer);
  if (response && response === shortResponse(input)) return { correct: true, score: 100, corrections: [] };
  const prompt = maskHesitations(answer);
  const attempt = maskHesitations(input);
  const result = alignJapanese(attempt, prompt);
  if (result.correct || (prompt === answer && attempt === input)) return result;

  // Punctuation is optional, so the learner may also have typed the original
  // interjection without its comma (e.g. あ、趣味 → あ趣味).
  const literal = alignJapanese(input, answer);
  return literal.score > result.score ? literal : result;
}

function alignJapanese(input: string, answer: string) {
  const actual = inputCharacters(input);
  let row: Step[] = [{ cost: 0, matches: 0 }];
  for (let j = 0; j < actual.length; j++) row.push(edit(row[j], "extra"));

  function advance(prefix: Step[], spelling: string) {
    let previous = prefix;
    for (const char of spelling.normalize("NFKC")) {
      const key = normalizeSpokenJapanese(char);
      if (!key) continue;
      const next = [edit(previous[0], "missing", char)];
      for (let j = 1; j <= actual.length; j++) {
        const diagonal = previous[j - 1];
        const aligned: Step = actual[j - 1].key === key
          ? { previous: diagonal, kind: "same", cost: diagonal.cost, matches: diagonal.matches + 1 }
          : edit(diagonal, "wrong", char);
        next.push(better(aligned, better(edit(previous[j], "missing", char), edit(next[j - 1], "extra"))));
      }
      previous = next;
    }
    return previous;
  }

  // Both spellings start at the same prefix. Merge only after the complete
  // annotated word, so mixing kanji and kana never needs 2^n full answers.
  for (const segment of japaneseSegments(answer)) {
    const written = advance(row, segment.text);
    if (segment.reading) {
      const spoken = advance(row, segment.reading);
      row = written.map((step, index) => better(step, spoken[index]));
    } else {
      row = written;
    }
  }

  const best = row[actual.length];
  const steps: Step[] = [];
  for (let step = best; step.previous; step = step.previous) steps.push(step);

  const corrections: Correction[] = [];
  let cursor = 0;
  let length = 0;
  for (const step of steps.reverse()) {
    if (step.kind !== "extra") length++;
    const start = actual[cursor]?.start ?? actual.at(-1)?.end ?? 0;
    const end = step.kind === "missing" ? start : actual[cursor++].end;
    if (!step.kind || step.kind === "same") continue;
    const last = corrections.at(-1);
    if (last && last.end === start && last.kind === step.kind) {
      last.end = end;
      last.expected += step.expected;
    } else {
      corrections.push({ start, end, kind: step.kind, expected: step.expected || "" });
    }
  }
  const correct = best.cost === 0;
  const score = correct ? 100 : Math.max(0, Math.min(99, Math.round(100 * (1 - best.cost / Math.max(1, length)))));
  return { score, correct, corrections };
}
