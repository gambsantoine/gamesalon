// Format des fichiers content/themes/*.json → thème interne (celui de src/types.ts).
//
// Fichier (lisible, évolutif) :
//   { "id", "name", "emoji", "hue", "category",
//     "questions": [ { "id", "text", "image"?, "seconds", "explication"?,
//                      "choices": [ { "text" | "image", "correct"?: true } ] } ] }
// Les bonnes réponses sont marquées sur le choix lui-même (`"correct": true`) ; « réponses multiples » = plus d'une bonne réponse.
// Interne : `correct` (indices) et `multiple` (booléen) : voir types.ts. Rien d'autre ne change.

const CHOICE_KEYS = new Set(["text", "image", "correct"]);
const QUESTION_KEYS = new Set(["id", "text", "image", "seconds", "choices", "explication"]);

export function toQuestion(q, where = q?.id ?? "?") {
  for (const k of Object.keys(q)) if (!QUESTION_KEYS.has(k)) throw new Error(`${where} : champ inconnu « ${k} » (attendu : ${[...QUESTION_KEYS].join(", ")})`);
  if (!Array.isArray(q.choices)) throw new Error(`${where} : "choices" doit être une liste d'objets`);
  const correct = [];
  const choices = q.choices.map((c, i) => {
    if (typeof c !== "object" || c === null) throw new Error(`${where} : le choix ${i + 1} doit être un objet { "text": … }`);
    for (const k of Object.keys(c)) if (!CHOICE_KEYS.has(k)) throw new Error(`${where} : choix ${i + 1}, champ inconnu « ${k} »`);
    if (c.correct === true) correct.push(i);
    const { correct: _ignored, ...rest } = c;
    return rest;
  });
  const { choices: _c, ...head } = q;
  return { ...head, choices, correct, ...(correct.length > 1 ? { multiple: true } : {}) };
}

export function toTheme(file) {
  return { ...file, questions: file.questions.map((q) => toQuestion(q, `${file.id}/${q.id}`)) };
}
