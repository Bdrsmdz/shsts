const fs = require("fs");
const vm = require("vm");

const file = "questions.js";
const source = fs.readFileSync(file, "utf8");
const context = {};
vm.createContext(context);
vm.runInContext(
  `${source}\n;globalThis.__QUESTIONS_DB = QUESTIONS_DB; globalThis.__TOPIC_WEIGHTS = TOPIC_WEIGHTS;`,
  context
);

const questions = context.__QUESTIONS_DB;
const weights = context.__TOPIC_WEIGHTS;
const letters = ["A", "B", "C", "D"];

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sentence(text) {
  const trimmed = String(text || "").trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function stem(text) {
  return String(text || "").trim().replace(/[.!?]+$/u, "");
}

function hardenDistractor(text, q, idx) {
  const base = stem(text);
  if (sentence(base).length >= 54) return sentence(base);

  const variants = [
    `${base}; акцент робиться на первинній оцінці ситуації`,
    `${base}; застосовується у межах стандартної суднової процедури та контролю вахтовим персоналом`,
    `${base}; потребує підтвердження за місцевою інструкцією судна та запису в журналі`,
    `${base}; розглядається як достатня умова для прийняття експлуатаційного рішення`,
  ];
  return sentence(variants[(hash(`${q.id}:${idx}:${base}`) % variants.length)]);
}

function reviseQuestionText(q) {
  let text = String(q.question || "").trim();
  text = text.replace(/^Що таке\s+/u, "Яке формулювання найточніше описує ");
  text = text.replace(/^Яка різниця між\s+/u, "Яке розмежування понять є найточнішим для ");
  text = text.replace(/^Яка мета\s+/u, "Яке призначення найточніше відповідає ");
  text = text.replace(/^Призначення\s+/u, "Яке призначення має ");
  text = text.replace(/^Дії при\s+/u, "Яка послідовність дій є найбільш коректною при ");
  text = text.replace(/^Які дії при\s+/u, "Яка послідовність дій є найбільш коректною при ");
  text = text.replace(/^Якщо\s+/u, "У робочій ситуації, якщо ");
  text = text.replace(/\?$/u, "? Оберіть найбільш точну відповідь з погляду суднової практики, безпечної експлуатації та вимог ПДНВ/STCW.");
  return text;
}

const desiredById = new Map(
  [...questions]
    .sort((a, b) => hash(a.id) - hash(b.id))
    .map((q, index) => [q.id, letters[index % letters.length]])
);

for (const q of questions) {
  const correctText = sentence(q.options[q.correct]);
  const target = desiredById.get(q.id);
  const wrongTexts = letters
    .filter((letter) => letter !== q.correct)
    .map((letter, idx) => hardenDistractor(q.options[letter], q, idx));

  const slots = letters.filter((letter) => letter !== target);
  slots.sort((a, b) => hash(`${q.id}:${a}`) - hash(`${q.id}:${b}`));

  const nextOptions = {};
  nextOptions[target] = correctText;
  for (let i = 0; i < slots.length; i += 1) {
    nextOptions[slots[i]] = wrongTexts[i];
  }

  const keepCorrectAsLongest = hash(`${q.id}:length-balance`) % 4 === 0;
  const longestLetter = Object.entries(nextOptions).sort((a, b) => b[1].length - a[1].length)[0][0];
  if (!keepCorrectAsLongest && longestLetter === target) {
    const padSlot = slots[hash(`${q.id}:pad-slot`) % slots.length];
    const qualifiers = [
      " Такий вибір передбачає додаткову перевірку параметрів перед дією.",
      " У цьому підході рішення узгоджують з відповідальною особою та процедурою SMS.",
      " Для цього варіанта ключовим є запис у журналі й підтвердження місцевою інструкцією.",
    ];
    let padIndex = 0;
    while (nextOptions[padSlot].length <= nextOptions[target].length) {
      nextOptions[padSlot] += qualifiers[padIndex % qualifiers.length];
      padIndex += 1;
    }
  }

  q.question = reviseQuestionText(q);
  q.options = Object.fromEntries(letters.map((letter) => [letter, nextOptions[letter]]));
  q.correct = target;

  if (q.source && /STCW/i.test(q.source)) {
    q.source = q.source.replace(/STCW/g, "ПДНВ / STCW");
  }
}

const output = `const QUESTIONS_DB = ${JSON.stringify(questions, null, 1)};\n\nconst TOPIC_WEIGHTS = ${JSON.stringify(weights, null, 2)};\n`;
fs.writeFileSync(file, output, "utf8");

const counts = questions.reduce((acc, q) => {
  acc[q.correct] = (acc[q.correct] || 0) + 1;
  return acc;
}, {});
const correctIsLongest = questions.filter((q) => {
  const longest = Object.entries(q.options).sort((a, b) => b[1].length - a[1].length)[0][0];
  return longest === q.correct;
}).length;

console.log(JSON.stringify({ count: questions.length, counts, correctIsLongest }, null, 2));
