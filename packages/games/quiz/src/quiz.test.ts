import { describe, expect, it } from "vitest";
import { quizGame, THEMES, validateQuestion, INTRO_MS, SUMMARY_MS, REVEAL_MS, MAX_SECONDS, MIN_SECONDS, success, type Question, type QuizState } from "./index.js";

const players = [{ playerId: "a", pseudo: "A", avatar: "x" }, { playerId: "b", pseudo: "B", avatar: "x" }, { playerId: "c", pseudo: "C", avatar: "x" }];
const single: Question = { id: "s", text: "Q ?", choices: [{ text: "1" }, { text: "2" }, { text: "3" }], correct: [1] };
const multi: Question = { id: "m", text: "Q ?", choices: [{ text: "1" }, { text: "2" }, { text: "3" }, { text: "4" }], correct: [0, 2], multiple: true };
const theme = { id: "t", name: "T", emoji: "x", hue: 1, questions: [single, multi] };
const ctx = (now = 1000) => ({ now, random: () => 0.5 });
const intro = (cfg: object = {}, ps = players) => quizGame.initialState({ themeId: "t", themes: [theme], count: 2, seconds: 20, ...cfg }, ps, ctx());
/** Question en cours : la phase de lecture de 5 s est passée, les options sont visibles, le chrono tourne depuis t = 1000. */
const start = (cfg: object = {}, ps = players) => { const s = intro(cfg, ps); return quizGame.reduce(s, { from: "timer", name: `i${s.index}` }, ctx(1000)).state; };
/** Rejoue les deux questions dans l'ordre mélangé par `random` : on lit l'état plutôt que de supposer l'ordre. */
const cur = (s: QuizState) => s.questions[s.index]!;

describe("banque d'essai", () => {
  it("toutes les questions sont valides, avec du texte et des choix de 30 caractères au plus", () => {
    for (const t of THEMES) for (const q of t.questions) expect(validateQuestion(q), `${t.id}/${q.id}`).toEqual([]);
  });
  it("contient des réponses uniques et multiples, des images, des nombres de choix 2, 3, 4 et 6", () => {
    const all = THEMES.flatMap((t) => t.questions);
    expect(all.some((q) => q.multiple)).toBe(true);
    expect(all.some((q) => q.image)).toBe(true);
    expect(all.some((q) => q.choices.some((c) => c.image && !c.text))).toBe(true);
    expect(new Set(all.map((q) => q.choices.length))).toEqual(new Set([2, 3, 4, 6]));
  });
  it("refuse une question mal formée", () => {
    expect(validateQuestion({ ...single, text: "" })).not.toEqual([]);
    expect(validateQuestion({ ...single, choices: [{ text: "x".repeat(31) }, { text: "b" }] })).not.toEqual([]);
    expect(validateQuestion({ ...single, choices: [{ text: "a" }] })).not.toEqual([]);
    expect(validateQuestion({ ...single, choices: Array.from({ length: 5 }, () => ({ text: "a" })), correct: [0] })).not.toEqual([]);
    expect(validateQuestion({ ...single, correct: [0, 1] })).not.toEqual([]);
  });
});

describe("déroulement", () => {
  it("la durée est bornée entre 5 et 30 secondes", () => {
    expect(start({ seconds: 90 }).seconds).toBe(MAX_SECONDS);
    expect(start({ seconds: 1 }).seconds).toBe(MIN_SECONDS);
    expect(MAX_SECONDS).toBe(30);
  });
  it("le lancement démarre la lecture : 5 s de question et d'image, sans options, sans réponse possible", () => {
    const s = intro();
    expect(s.phase).toBe("intro");
    expect(INTRO_MS).toBe(5000);
    expect(quizGame.start(s)).toEqual([{ type: "timer", id: "i0", endsAt: 1000 + INTRO_MS }]);
    const v = quizGame.view(s, "player", "a") as { question: { choices: unknown[]; text: string; correct?: unknown; choiceCount: number }; phase: string };
    expect(v.phase).toBe("intro");
    expect(v.question.text).toBeTruthy();
    expect(v.question.choices).toEqual([]); // les options n'arrivent qu'après la lecture
    expect(v.question.choiceCount).toBeGreaterThan(1);
    const early = quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [0] } }, ctx(2000)).state;
    expect(early.answers.a).toBeUndefined();
  });
  it("après la lecture, les options apparaissent et le chrono défini par la question démarre", () => {
    const withOwn = { ...theme, questions: [{ ...single, seconds: 12 }] };
    const s = intro({ count: 1, themes: [withOwn] });
    const r = quizGame.reduce(s, { from: "timer", name: "i0" }, ctx(6000));
    expect(r.state.phase).toBe("question");
    expect(r.state.endsAt).toBe(6000 + 12_000); // 12 s : la durée vient de la question, pas du réglage (20 s)
    expect(r.effects).toEqual([{ type: "timer", id: "q0", endsAt: 18_000 }]);
    const v = quizGame.view(r.state, "player", "a") as { question: { choices: unknown[] }; seconds: number };
    expect(v.question.choices).toHaveLength(3);
    expect(v.seconds).toBe(12);
  });
  it("sans durée dans la question, le réglage de la partie s'applique ; toujours entre 5 et 30 s", () => {
    expect(start({ seconds: 20 }).duration).toBe(20_000);
    const long = { ...theme, questions: [{ ...single, seconds: 90 }] };
    expect(start({ count: 1, themes: [long] }).duration).toBe(30_000);
    expect(validateQuestion({ ...single, seconds: 90 })).not.toEqual([]);
    expect(validateQuestion({ ...single, seconds: 12 })).toEqual([]);
  });
  it("l'hôte peut passer la lecture et lancer tout de suite le chrono", () => {
    const s = intro();
    const r = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(2000));
    expect(r.state.phase).toBe("question");
    expect(r.effects).toEqual([{ type: "cancelTimer", id: "i0" }, { type: "timer", id: "q0", endsAt: 22_000 }]);
  });
  it("les bonnes réponses ne sont jamais visibles avant la révélation, pour aucun rôle", () => {
    const s = start();
    for (const role of ["display", "host", "player"] as const) {
      const v = quizGame.view(s, role, "a") as { question: Record<string, unknown>; counts?: unknown };
      expect(v.question.correct).toBeUndefined();
      expect(v.counts).toBeUndefined();
    }
  });
  it("une seule réponse par joueur, ignorée si hors choix ou si plusieurs cases pour une réponse unique", () => {
    let s = start();
    const q = cur(s);
    const wrongShape = q.multiple ? { choices: [] } : { choices: [0, 1] };
    expect(quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: wrongShape }, ctx(2000)).state.answers.a).toBeUndefined();
    expect(quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [99] } }, ctx(2000)).state.answers.a).toBeUndefined();
    s = quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [q.correct[0]!] } }, ctx(2000)).state;
    const again = quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [0] } }, ctx(2100)).state;
    expect(again.answers.a!.choices).toEqual([q.correct[0]]);
  });
  it("fin anticipée quand tous ont répondu, avec annulation du minuteur", () => {
    let s = start();
    const q = cur(s);
    let effects: unknown[] = [];
    for (const id of ["a", "b", "c"]) ({ state: s, effects } = quizGame.reduce(s, { from: "player", playerId: id, name: "answer", data: { choices: q.multiple ? q.correct : [q.correct[0]!] } }, ctx(3000)));
    expect(s.phase).toBe("reveal");
    expect(effects).toEqual([{ type: "cancelTimer", id: "q0" }, { type: "timer", id: "r0", endsAt: 3000 + REVEAL_MS }]);
  });
  it("à la fin du minuteur la révélation donne les points, 100 au plus vite et 50 à la dernière seconde", () => {
    let s = start({ count: 1, themeId: "t", themes: [{ ...theme, questions: [single] }] });
    s = quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [1] } }, ctx(1000)).state; // instantané
    s = quizGame.reduce(s, { from: "player", playerId: "b", name: "answer", data: { choices: [1] } }, ctx(1000 + 20_000)).state; // dernière seconde
    s = quizGame.reduce(s, { from: "player", playerId: "c", name: "answer", data: { choices: [0] } }, ctx(5000)).state; // faux
    expect(s.phase).toBe("reveal");
    expect(s.totals).toEqual({ a: 100, b: 50, c: 0 });
    expect(s.rights).toEqual({ a: 1, b: 1, c: 0 });
  });
  it("le minuteur révèle même sans réponse ; un minuteur périmé est ignoré", () => {
    const s = start();
    expect(quizGame.reduce(s, { from: "timer", name: "q7" }, ctx(9999)).state.phase).toBe("question");
    const r = quizGame.reduce(s, { from: "timer", name: "q0" }, ctx(30_000)).state;
    expect(r.phase).toBe("reveal");
    expect(r.totals).toEqual({ a: 0, b: 0, c: 0 });
  });
  it("la révélation donne le nombre de votants par option, partout", () => {
    let s = start({ count: 1, themes: [{ ...theme, questions: [single] }] });
    for (const [id, c] of [["a", 1], ["b", 1], ["c", 2]] as const)
      s = quizGame.reduce(s, { from: "player", playerId: id, name: "answer", data: { choices: [c] } }, ctx(2000)).state;
    for (const role of ["display", "host", "player"] as const) {
      const v = quizGame.view(s, role, "a") as { counts: number[]; question: { correct: number[] } };
      expect(v.counts).toEqual([0, 2, 1]);
      expect(v.question.correct).toEqual([1]);
    }
  });
  it("hôte : « suivant » enchaîne, la dernière question termine la partie et les scores sont exposés", () => {
    let s = start();
    s = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(2000)).state;
    expect(s.phase).toBe("reveal");
    const sm = quizGame.reduce(s, { from: "host", name: "next" }, ctx(3000));
    expect(sm.state.phase).toBe("summary"); // 3 s de récapitulatif des vitesses avant la suite
    expect(sm.effects).toEqual([{ type: "cancelTimer", id: "r0" }, { type: "timer", id: "s0", endsAt: 3000 + SUMMARY_MS }]);
    const n = quizGame.reduce(sm.state, { from: "timer", name: "s0" }, ctx(3000 + SUMMARY_MS));
    expect(n.state.index).toBe(1);
    expect(n.state.phase).toBe("intro"); // la question suivante commence par sa lecture
    expect(n.effects).toEqual([{ type: "timer", id: "i1", endsAt: 3000 + SUMMARY_MS + INTRO_MS }]);
    s = quizGame.reduce(n.state, { from: "timer", name: "i1" }, ctx(8000)).state;
    s = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(9000)).state;
    s = quizGame.reduce(s, { from: "host", name: "next" }, ctx(5000)).state;
    expect(s.phase).toBe("summary");
    s = quizGame.reduce(s, { from: "timer", name: "s1" }, ctx(5000 + SUMMARY_MS)).state;
    expect(quizGame.isFinished(s)).toBe(true);
    expect(quizGame.scores!(s)).toEqual(s.totals);
  });
  it("révélation : vitesses de réponse triées, non-répondants en dernier", () => {
    let s = start();
    s = quizGame.reduce(s, { from: "player", playerId: "b", name: "answer", data: { choices: [1] } }, ctx(1500)).state;
    s = quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [1] } }, ctx(1200)).state;
    s = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(2000)).state;
    const v = quizGame.view(s, "display") as { speeds: { playerId: string; ms: number | null }[] };
    expect(v.speeds.map((x) => x.playerId)[0]).toBe("a");
    expect(v.speeds.map((x) => x.playerId).slice(0, 2)).toEqual(["a", "b"]);
    expect(v.speeds.slice(2).every((x) => x.ms === null)).toBe(true);
  });
  it("hôte : « passer » saute la révélation ou le récapitulatif vers la question suivante", () => {
    let s = start();
    s = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(2000)).state;
    expect(s.phase).toBe("reveal");
    const n = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(2500));
    expect(n.state.phase).toBe("intro");
    expect(n.state.index).toBe(1);
    let m = quizGame.reduce(s, { from: "host", name: "next" }, ctx(2500)).state;
    expect(m.phase).toBe("summary");
    const k = quizGame.reduce(m, { from: "host", name: "skip" }, ctx(2600));
    expect(k.state.index).toBe(1);
    expect(k.effects[0]).toEqual({ type: "cancelTimer", id: "s0" });
  });
  it("« suivant » est refusé pendant la question ; un joueur ne peut pas passer", () => {
    const s = start();
    expect(quizGame.reduce(s, { from: "host", name: "next" }, ctx(2000)).state.phase).toBe("question");
    expect(quizGame.reduce(s, { from: "player", playerId: "a", name: "skip" }, ctx(2000)).state.phase).toBe("question");
  });
});

describe("réponses multiples", () => {
  it("tout juste = tout ; chaque mauvaise case retire une bonne ; jamais négatif", () => {
    const a = (choices: number[]) => ({ choices, at: 0 });
    expect(success(multi, a([0, 2]))).toBe(1);
    expect(success(multi, a([0]))).toBe(0.5);
    expect(success(multi, a([0, 2, 1]))).toBe(0.5);
    expect(success(multi, a([1, 3]))).toBe(0);
    expect(success(multi, undefined)).toBe(0);
  });
  it("points partiels, mais « bonne réponse » (compteur final) seulement si tout est juste", () => {
    let s = start({ count: 1, themes: [{ ...theme, questions: [multi] }] });
    s = quizGame.reduce(s, { from: "player", playerId: "a", name: "answer", data: { choices: [0, 2] } }, ctx(1000)).state;
    s = quizGame.reduce(s, { from: "player", playerId: "b", name: "answer", data: { choices: [0] } }, ctx(1000)).state;
    s = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(1000)).state;
    expect(s.totals).toEqual({ a: 100, b: 50, c: 0 });
    expect(s.rights).toEqual({ a: 1, b: 0, c: 0 });
  });
});

describe("redémarrage du serveur", () => {
  it("réarme le minuteur de la phase en cours : lecture, chrono, minuteur de 5 s en révélation", () => {
    const i = intro();
    expect(quizGame.resume!(i, ctx())).toEqual([{ type: "timer", id: "i0", endsAt: i.endsAt }]);
    const q = start();
    expect(quizGame.resume!(q, ctx())).toEqual([{ type: "timer", id: "q0", endsAt: q.endsAt }]);
    const r = quizGame.reduce(q, { from: "host", name: "skip" }, ctx(2000)).state;
    expect(quizGame.resume!(r, ctx())).toEqual([{ type: "timer", id: "r0", endsAt: r.endsAt }]);
  });
  it("résultat : 5 s puis récapitulatif tout seul (sans l'hôte) ; l'hôte peut passer avant", () => {
    let s = start();
    const r = quizGame.reduce(s, { from: "host", name: "skip" }, ctx(2000));
    expect(r.state.phase).toBe("reveal");
    expect(r.state.endsAt).toBe(2000 + REVEAL_MS);
    expect(r.effects).toContainEqual({ type: "timer", id: "r0", endsAt: 2000 + REVEAL_MS });
    const auto = quizGame.reduce(r.state, { from: "timer", name: "r0" }, ctx(2000 + REVEAL_MS));
    expect(auto.state.phase).toBe("summary");
    expect(auto.effects).toEqual([{ type: "timer", id: "s0", endsAt: 2000 + REVEAL_MS + SUMMARY_MS }]);
    expect(quizGame.reduce(auto.state, { from: "timer", name: "r0" }, ctx(9000)).state.phase).toBe("summary"); // minuteur périmé ignoré
    s = r.state;
  });
});


describe("quiz : explication de la réponse", () => {
  const q: Question = { id: "x", text: "Capitale du Canada ?", choices: [{ text: "Toronto" }, { text: "Ottawa" }], correct: [1] };
  it("optionnelle, 1 à 220 caractères", () => {
    expect(validateQuestion({ ...q, explication: "Ottawa est la capitale fédérale depuis 1866." })).toEqual([]);
    expect(validateQuestion({ ...q, explication: "  " })).toHaveLength(1);
    expect(validateQuestion({ ...q, explication: "x".repeat(221) })).toHaveLength(1);
  });
});

describe("présence : les absents ne retardent pas la manche", () => {
  const answer = (s: QuizState, id: string) => quizGame.reduce(s, { from: "player", playerId: id, name: "answer", data: { choices: [0] } }, ctx(1100)).state;
  const presence = (s: QuizState, away: string[]) => quizGame.reduce(s, { from: "timer", name: "presence", data: { away } }, ctx(1200)).state;
  it("tous les présents ont répondu : la question se clôt dès que le dernier est déclaré absent", () => {
    let s = start({ count: 1, themes: [{ ...theme, questions: [single] }] }); // une seule question à réponse unique
    expect(cur(s).multiple).toBeFalsy();
    s = answer(answer(s, "a"), "b");
    expect(s.phase).toBe("question");
    s = presence(s, ["c"]);
    expect(s.phase).toBe("reveal");
  });
  it("tout le monde absent : on attend le minuteur", () => {
    const s = presence(start({ count: 1 }), ["a", "b", "c"]);
    expect(s.phase).toBe("question");
  });
});
