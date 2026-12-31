import { useState, type ReactNode } from "react";
import { roleDef, type Composition, type Pace, type RoleId, type Voice, VOICES } from "@canape/game-werewolf";
import type { PlayerInfo, RoomView } from "@canape/core";
import { Avatar } from "../avatar";
import { Alert, Wizard } from "./form";
import { CAMP_NAME, PICK_GROUPS, ROLE_DESC, roleCamp, roleName, roleReady } from "../ww/pick-roles";
import { WW_MIN, addRole, checkPick, decodeComposition, encodeComposition, isMultiple, removeRole, replaced, suggestComposition, type PickCheck } from "../ww/pick-logic";
import { twp } from "../ww/pick-text";
import "./ww-pick.css";

/** Assistant de l'hôte de Loup-Garou : cartes (pastilles), réglages, récapitulatif ; les mêmes vues en lecture seule pour la TV (`edit` absent). */
export interface WwOpts { composition: Composition; revealDead: boolean; pace: Pace; voice: Voice; music: boolean; decoyPenalty: "block" | "none" }
export type WwView = "cards" | "settings" | "recap";
export const WW_STEP_VIEW: WwView[] = ["cards", "settings", "recap"];

/** /dev/screen seulement : ouvre l'assistant déjà sur l'étape décrite par `choosing` (aucun effet en vrai). */
export function wwDev(view: RoomView): { step: 1 | 2 | 3 | 4; o: WwOpts } | null {
  if (!location.pathname.startsWith("/dev/screen") || view.choosing?.game !== "werewolf") return null;
  const f = wwFromFlat(view.choosing.opts);
  return { step: view.choosing.step === "game" ? 1 : ((WW_STEP_VIEW.indexOf(f.v) + 2) as 2 | 3 | 4), o: f.o };
}

export function useWwOptions(n: number, init?: WwOpts) {
  const [o, setO] = useState<WwOpts>(() => init ?? ({ composition: suggestComposition(Math.max(WW_MIN, n)), revealDead: true, pace: "normal", voice: "long", music: true, decoyPenalty: "block" }));
  return { o, set: (p: Partial<WwOpts>) => setO((x) => ({ ...x, ...p })) };
}
/** Valeurs simples pour `host.choosing` (la TV recopie l'assistant) : composition codée sur ≤ 40 caractères. */
export const wwFlat = (o: WwOpts, v: WwView) => ({ v, c: encodeComposition(o.composition), rd: o.revealDead, pace: o.pace, voice: o.voice, music: o.music, decoy: o.decoyPenalty });
export function wwFromFlat(f: Record<string, string | number | boolean> | undefined): { o: WwOpts; v: WwView } {
  const pace = f?.pace === "fast" || f?.pace === "long" ? f.pace : "normal";
  return {
    v: f?.v === "settings" || f?.v === "recap" ? f.v : "cards",
    o: { composition: decodeComposition(String(f?.c ?? "")), revealDead: f?.rd !== false, pace, voice: f?.voice === "off" || f?.voice === "short" ? f.voice : "long", music: f?.music !== false, decoyPenalty: f?.decoy === "none" ? "none" : "block" },
  };
}
export const wwHasDecoy = (c: Composition) => !!(c["chatty-wolf"] || c["letter-wolf"]);

/** Pied de l'assistant : ce qu'il manque ou déborde, ou l'erreur du moteur (rien quand la composition est valide). */
export function wwCardsNote(c: PickCheck, n: number): string {
  if (c.ok) return "";
  if (n < WW_MIN) return c.errors[0]!;
  return c.need < 0 ? twp.noteRemove(-c.need) : c.need > 0 ? twp.noteAdd(c.need) : twp.noteFix;
}

export const WwTotal = ({ c, n }: { c: PickCheck; n: number }) => (
  <span className="wwp-total" data-bad={c.total !== n || !c.ok ? "true" : undefined} role="status" aria-label={twp.countLabel(c.total, n)}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M4 16V6a2 2 0 0 1 2-2h10" /></svg>
    {twp.count(c.total, n)}{c.ok && <span aria-hidden> ✓</span>}
  </span>
);

export function WwCardsTools({ o, set, n }: { o: WwOpts; set: (p: Partial<WwOpts>) => void; n: number }) {
  return (
    <span className="wwp-tools">
      <button type="button" className="wwp-ghost" onClick={() => set({ composition: suggestComposition(Math.max(WW_MIN, n)) })}>{twp.suggest}</button>
      <button type="button" className="wwp-ghost" onClick={() => set({ composition: {} })}>{twp.clear}</button>
    </span>
  );
}

function Pastille({ id, n, auto, state, active, edit, onPick, onAdd, onSub }: {
  id: RoleId; n: number; auto: number; state: "ok" | "soon" | "replaced"; active: boolean; edit: boolean; onPick: () => void; onAdd: () => void; onSub: () => void;
}) {
  const name = roleName(id), multi = isMultiple(id), off = state !== "ok";
  const disc = <img src={`/ww/roles/${id}.svg`} alt="" draggable={false} />;
  return (
    <li className="wwp" data-camp={roleCamp(id)} data-on={n > 0 ? "true" : undefined} data-off={off ? "true" : undefined} data-active={active ? "true" : undefined} data-edit={edit ? "true" : undefined}>
      <span className="wwp-faceWrap">
        {edit
          ? <button type="button" className="wwp-face" onClick={onPick} onMouseEnter={onPick} aria-label={`${name} : ${ROLE_DESC[id]}`}>{disc}</button>
          : <span className="wwp-face">{disc}</span>}
        {n > 1 && <b className="wwp-n" aria-label={`${n} cartes`}>{n}</b>}
      </span>
      {edit && (
        <span className="wwp-ctl">
          {multi && n > 0 && <button type="button" className="wwp-b" data-k="sub" onClick={onSub} aria-label={twp.less(name)}>−</button>}
          {!multi && n > 0
            ? <button type="button" className="wwp-b" data-k="del" onClick={onSub} aria-label={twp.remove(name)}>×</button>
            : <button type="button" className="wwp-b" data-k="add" disabled={off} onClick={onAdd} aria-label={twp.add(name)}>+</button>}
        </span>
      )}
      <span className="wwp-name">{name}</span>
      {off && <span className="wwp-tag">{state === "soon" ? twp.soon : twp.replaced}</span>}
      {auto > 0 && <span className="wwp-auto">{twp.auto(auto)}</span>}
    </li>
  );
}

/** Grille des rôles. Éditable : tous les rôles par groupe, boutons + − ×. Lecture seule : seulement les cartes du paquet (compte final, ajouts compris). */
export function WwGrid({ o, set, n, sel, setSel, edit }: { o: WwOpts; set?: (p: Partial<WwOpts>) => void; n: number; sel?: RoleId | null; setSel?: (r: RoleId) => void; edit?: boolean }) {
  const c = checkPick(o.composition, n);
  const comp = o.composition;
  return (
    <div className="wwg" data-edit={edit ? "true" : "false"}>
      {PICK_GROUPS.map((g) => {
        const roles = edit ? g.roles : g.roles.filter((r) => (c.composition[r] ?? 0) > 0);
        if (!roles.length) return null;
        return (
          <section key={g.id} className="wwg-grp" data-g={g.id} aria-labelledby={`wwg-${g.id}`}>
            <h3 id={`wwg-${g.id}`} data-camp={g.camp}>{g.title}{g.camp === "variant" && <small> {twp.variantsHint}</small>}</h3>
            <ul>
              {roles.map((r) => (
                <Pastille key={r} id={r} edit={!!edit} n={edit ? (comp[r] ?? 0) : (c.composition[r] ?? 0)} auto={edit ? (c.added[r] ?? 0) : 0}
                  state={!roleReady(r) ? "soon" : replaced(comp, r) ? "replaced" : "ok"} active={sel === r}
                  onPick={() => setSel?.(r)} onAdd={() => { set?.({ composition: addRole(comp, r) }); setSel?.(r); }} onSub={() => set?.({ composition: removeRole(comp, r) })} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Description du rôle touché (ou du premier rôle du paquet), avec ses ajouts automatiques. */
export function WwDesc({ o, sel }: { o: WwOpts; sel: RoleId | null }) {
  const r = sel ?? (Object.keys(o.composition)[0] as RoleId | undefined);
  if (!r) return <div className="wwp-desc" aria-live="polite"><p>Touche un rôle pour lire sa description.</p></div>;
  const add = Object.entries(roleDef(r)?.autoAdd?.(o.composition) ?? {}).filter(([, k]) => (k ?? 0) > 0);
  return (
    <div className="wwp-desc" aria-live="polite" data-camp={roleCamp(r)}>
      <img src={`/ww/roles/${r}.svg`} alt="" />
      <div><b>{roleName(r)} <span className="wwp-camp">{CAMP_NAME[roleCamp(r)]}</span></b>
        <p>{ROLE_DESC[r]}{add.length > 0 && <> <em>{twp.addAuto}{add.map(([k, v]) => `+${v} ${roleName(k as RoleId)}`).join(", ")}.</em></>}</p></div>
    </div>
  );
}

/** Étape « Cartes » : messages du moteur, grille, description. `edit` absent = miroir TV. */
export function WwCards({ o, set, n, edit }: { o: WwOpts; set?: (p: Partial<WwOpts>) => void; n: number; edit?: boolean }) {
  const [sel, setSel] = useState<RoleId | null>(null);
  const c = checkPick(o.composition, n);
  return (
    <>
      {edit && (c.errors.length > 0 || c.autos.length > 0) && (
        <div className="wwp-msgs">
          {c.errors.map((e) => <Alert key={e} kind="error">{e}</Alert>)}
          {c.autos.map((e) => <Alert key={e} kind="warn">{e}</Alert>)}
        </div>
      )}
      <WwGrid o={o} set={set} n={n} edit={edit} sel={sel} setSel={setSel} />
      {edit && <WwDesc o={o} sel={sel} />}
    </>
  );
}

function Seg<T extends string | boolean>({ label, value, items, onChange }: { label: string; value: T; items: [T, string][]; onChange?: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="wws-seg">
      {items.map(([v, l]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} disabled={!onChange} onClick={() => onChange?.(v)}>{l}</button>
      ))}
    </div>
  );
}
const Block = ({ title, hint, children }: { title: string; hint: string; children: ReactNode }) => <section className="wws"><h3>{title}</h3><p>{hint}</p>{children}</section>;

/** Étape « Réglages » (`set` absent = miroir TV, boutons inertes). */
export function WwSettings({ o, set }: { o: WwOpts; set?: (p: Partial<WwOpts>) => void }) {
  const yn: [boolean, string][] = [[true, twp.yes], [false, twp.no]];
  return (
    <div className="wws-grid" inert={!set || undefined}>
      <Block title={twp.revealTitle} hint={twp.revealHint}><Seg<boolean> label={twp.revealTitle} value={o.revealDead} items={yn} onChange={set && ((v) => set({ revealDead: v }))} /></Block>
      <Block title={twp.paceTitle} hint={twp.paceHint}><Seg<Pace> label={twp.paceTitle} value={o.pace} items={(["fast", "normal", "long"] as Pace[]).map((p): [Pace, string] => [p, twp.pace[p]])} onChange={set && ((v) => set({ pace: v }))} /></Block>
      <Block title={twp.voiceTitle} hint={twp.voiceHint}><Seg<Voice> label={twp.voiceTitle} value={o.voice} items={VOICES.map((v): [Voice, string] => [v, twp.voice[v]])} onChange={set && ((v) => set({ voice: v }))} /></Block>
      <Block title={twp.musicTitle} hint={twp.musicHint}><Seg<boolean> label={twp.musicTitle} value={o.music} items={yn} onChange={set && ((v) => set({ music: v }))} /></Block>
      {wwHasDecoy(o.composition) && (
        <Block title={twp.decoyTitle} hint={twp.decoyHint}><Seg<"block" | "none"> label={twp.decoyTitle} value={o.decoyPenalty} items={[["block", twp.decoy.block], ["none", twp.decoy.none]]} onChange={set && ((v) => set({ decoyPenalty: v }))} /></Block>
      )}
    </div>
  );
}

/** Étape « Lancement » : cartes du paquet, réglages choisis, joueurs. */
export function WwRecap({ o, n, players }: { o: WwOpts; n: number; players: PlayerInfo[] }) {
  const c = checkPick(o.composition, n);
  const rows: [string, string][] = [
    [twp.recapRows.reveal, o.revealDead ? twp.revealed : twp.hidden], [twp.recapRows.pace, twp.pace[o.pace]],
    [twp.recapRows.voice, twp.voice[o.voice]], [twp.recapRows.music, o.music ? twp.on : twp.off],
    ...(wwHasDecoy(o.composition) ? [[twp.recapRows.decoy, twp.decoy[o.decoyPenalty]] as [string, string]] : []),
  ];
  return (
    <div className="wwr">
      <section aria-label={twp.recapCards(c.total)}>
        <h3>{twp.recapCards(c.total)}</h3>
        <div className="wwr-cards"><WwGrid o={o} n={n} /></div>
      </section>
      <div className="wwr-side">
        <section><h3>{twp.recapSettings}</h3>
          <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
        <section><h3>{twp.recapPlayers(players.length)}</h3>
          <ul className="wwr-players">{players.map((p) => <li key={p.playerId}><Avatar seed={p.avatar} size={28} /><span>{p.pseudo}</span></li>)}</ul></section>
      </div>
    </div>
  );
}

/** Miroir TV de l'assistant (étapes Cartes, Réglages, Lancement) : mêmes vues, lecture seule. */
export function WwChoosing({ view }: { view: RoomView }) {
  const c = view.choosing!;
  const { o, v } = wwFromFlat(c.opts);
  const n = view.players.length + (view.mode === "host" ? 1 : 0);
  const chk = checkPick(o.composition, n);
  const i = WW_STEP_VIEW.indexOf(v);
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">{twp.tvHost[v]}</p>
      <Wizard mirror skin="ww" steps={twp.steps} now={i + 1} title={[twp.cardsTv, twp.settingsTv, twp.recapTv][i]} aside={v === "cards" ? <WwTotal c={chk} n={n} /> : undefined} note={v === "cards" ? twp.tvNote(chk.total, n) : twp.tvHost[v]}>
        {v === "cards" && <WwCards o={o} n={n} />}
        {v === "settings" && <WwSettings o={o} />}
        {v === "recap" && <WwRecap o={o} n={n} players={view.players} />}
      </Wizard>
    </>
  );
}
