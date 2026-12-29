import { useEffect, useRef, useState } from "react";
import type { ChatChannel, WwChat } from "@canape/game-werewolf";
import { Avatar } from "../avatar";
import { fill, P } from "../ww/phone-text";
import { ww } from "../ww/text";

export interface Who { name: (id: string) => string; avatar: (id: string) => string | null }

/** Fil d'un chat de nuit (loups, Petite Fille, amoureux, morts) : lignes, messages rapides, saisie de 80 caractères. `top` = bandeau d'en-tête (ex. cible des loups). */
export function WwChatView({ channel, chat, me, who, title, sub, icon, targets, top, send }: {
  channel: ChatChannel; chat: WwChat; me: string; who: Who; title: string; sub: string; icon: string;
  targets?: Record<string, string>; top?: React.ReactNode; send: (name: "chat" | "quick", data: { channel: ChatChannel; text?: string; id?: string }) => void;
}) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [chat.lines.length]);
  const submit = () => { const t = text.trim(); if (!t || !chat.canWrite) return; send("chat", { channel, text: t }); setText(""); };
  const author = (from: string) => from === me ? P.you : from.startsWith("anon") ? fill(P.anon, { n: from.slice(4) }) : channel === "wolves" ? fill(P.wolfTag, { name: who.name(from) }) : channel === "dead" ? fill(P.deadTag, { name: who.name(from) }) : who.name(from);
  return (
    <section className="wwph-chat" aria-label={title}>
      <div className="wwph-note wwph-note-row"><span className="wwph-note-ico" aria-hidden>{icon}</span><div><b>{title}</b><p>{sub}</p></div></div>
      {top}
      <div className="wwph-lines" role="log" aria-live="polite">
        {chat.lines.map((l) => {
          const mine = l.from === me, face = who.avatar(l.from), aim = targets?.[l.from];
          return (
            <div key={l.id} className="wwph-line" data-mine={mine || undefined}>
              {!mine && <span className="wwph-line-face">{face ? <Avatar seed={face} size={36} /> : <span className="wwph-anon" aria-hidden>?</span>}</span>}
              <div className="wwph-bubble"><b>{author(l.from)}</b><span>{l.text.startsWith("ww.") ? ww(l.text) : l.text}</span>{aim && <i className="wwph-aim">{fill(P.aims, { a: who.name(aim) })}</i>}</div>
              {mine && <span className="wwph-line-face">{face && <Avatar seed={face} size={36} />}</span>}
            </div>
          );
        })}
        <div ref={end} />
      </div>
      {chat.canWrite ? (
        <>
          {chat.quick.length > 0 && <div className="wwph-quick">{chat.quick.map((q) => <button key={q} type="button" className="wwph-pill" onClick={() => send("quick", { channel, id: q })}>{ww(q)}</button>)}</div>}
          <form className="wwph-write" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <input className="wwph-input" value={text} maxLength={80} placeholder={P.writeTo[channel]} aria-label={P.writeTo[channel]} onChange={(e) => setText(e.target.value)} enterKeyHint="send" />
            <button type="submit" className="wwph-send" aria-label={P.send} disabled={!text.trim()}>➤</button>
            <span className="wwph-count" aria-hidden>{text.length}/80</span>
          </form>
        </>
      ) : <p className="wwph-note wwph-readonly">{channel === "wolves" ? P.spyRead : P.closed}</p>}
    </section>
  );
}
