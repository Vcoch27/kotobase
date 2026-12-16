const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const lessons = require("../src/data/choukai-lessons.json");

function load(name) {
  const source = fs.readFileSync(`src/lib/${name}.ts`, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, load);
  return exports;
}

const { compareJapanese, plainJapanese, japaneseSegments } = load("choukai");
const answer = lessons.find(lesson => lesson.id === "tncs-8").cues[2].ja;

test("lesson 8 accepts independent kanji, reading and kana choices", () => {
  for (const input of [
    "そういえば、わたし最近いいものかったんですよ",
    "そういえば私さいきんいいもの買ったんですよ。",
    "そういえば ワタシ さいきん いいもの ｶｯﾀんですよ",
    "そういえば、私、最近いいもの買ったんですよ。",
  ]) {
    assert.deepEqual(compareJapanese(input, answer), { correct: true, score: 100, corrections: [] });
  }
  for (const input of ["私わたし", "わた私", "わだし", "私たし", "わた", "僕"]) {
    assert.equal(compareJapanese(input, "私(わたし)").correct, false);
  }
});

test("corrections point into the original textarea, even across punctuation and newlines", () => {
  const input = "そういえば、わたし\n最近いいも買ったんですょ。";
  const result = compareJapanese(input, answer);
  assert.deepEqual(result.corrections, [
    { kind: "missing", start: input.indexOf("買"), end: input.indexOf("買"), expected: "の" },
    { kind: "wrong", start: input.indexOf("ょ"), end: input.indexOf("ょ") + 1, expected: "よ" },
  ]);
  assert.ok(result.score < 100);
  assert.deepEqual(compareJapanese("🙂 ｶﾞ、ささよ", "がよ").corrections,
    [{ kind: "extra", start: 6, end: 8, expected: "" }]);
  assert.deepEqual(compareJapanese("私。", "私(わたし)です").corrections,
    [{ kind: "missing", start: 1, end: 1, expected: "です" }]);
  assert.deepEqual(compareJapanese("です", "私(わたし)です").corrections,
    [{ kind: "missing", start: 0, end: 0, expected: "私" }]);
});

test("hesitations may be skipped or varied, without skipping ordinary words or a whole cue", () => {
  for (const filler of ["えっと", "えーっと、", "えーと", "えー", "ええ、", "あ、", "あのー、", "うーん、", "あー"]) {
    assert.equal(compareJapanese("わたしです", filler + "私(わたし)です").correct, true, filler);
    assert.equal(compareJapanese(filler + "私です", "えっと、私(わたし)です").correct, true, filler);
  }
  assert.equal(compareJapanese("始めたのは3年前です", "始(はじ)めたのはうーん3年前(ねんまえ)です").correct, true);
  assert.equal(compareJapanese("ガガは社会的", "ガガはえー社会的(しゃかいてき)").correct, true);
  assert.equal(compareJapanese("あ趣味は", "あ、趣味(しゅみ)は").correct, true);
  assert.equal(compareJapanese("へー", "へえ。").correct, true);
  assert.equal(compareJapanese("うん", "うーん").correct, true);
  assert.equal(compareJapanese("エー", "ええ。").correct, true);
  assert.equal(compareJapanese("えーっと、私でし", "私(わたし)です").corrections[0].start, 7);
  for (const [input, answer] of [["人", "あの人(ひと)"], ["じゃ", "じゃあ"], ["。", "うーん"], ["えっと", "私(わたし)です"], ["え", "ええ。"]]) {
    assert.equal(compareJapanese(input, answer).correct, false, answer);
  }
});

test("every lesson accepts its written form, readings and alternating forms", () => {
  for (const lesson of lessons) {
    for (const { ja } of lesson.cues) {
      const parts = japaneseSegments(ja);
      const kana = parts.map(part => part.reading ?? part.text).join("");
      assert.doesNotMatch(kana, /[一-龯]/u, ja);
      const mixed = parts.map((part, index) => index % 2 ? part.text : part.reading ?? part.text).join("");
      for (const input of [plainJapanese(ja), kana, mixed]) {
        assert.equal(compareJapanese(input, ja).correct, true, input);
      }
    }
  }
});
