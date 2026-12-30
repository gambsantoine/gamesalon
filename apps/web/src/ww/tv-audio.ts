import { useEffect, useRef, useState } from "react";
import type { WwView } from "@canape/game-werewolf";
import { conn } from "../net";
import { armUnlock, playWwSound, setAmbience, stopAllSounds, useSoundState } from "../sound";
import { ambienceOf, snapOfWw, wwCues, type TvSnap } from "./tv-logic";
import { onSpeaking, say, stopVoice } from "./voice";

/**
 * Son de la télé : ambiance jour/nuit (`options.music`), effets, et voix du narrateur (`options.voice`).
 * `enabled` : cet appareil est l'écran partagé. Rien ne sonne tant que l'audio n'est pas débloqué par un geste ou si le son est coupé.
 */
export function useWwAudio(g: WwView, narration: string, enabled: boolean): void {
  const { muted, unlocked } = useSoundState();
  const [speaking, setSpeaking] = useState(false);
  const live = enabled && unlocked && !muted;
  const music = live && g.options.music, voice = live && g.options.voice;
  useEffect(() => { if (enabled) armUnlock(); }, [enabled]);
  useEffect(() => onSpeaking(setSpeaking), []);
  useEffect(() => { setAmbience(music ? ambienceOf(g.phase) : null, speaking); }, [music, g.phase, speaking]);
  useEffect(() => () => setAmbience(null), []);

  const prev = useRef<TvSnap | null>(null);
  useEffect(() => {
    const snap = snapOfWw(g);
    const cues = music ? wwCues(prev.current, snap) : [];
    prev.current = snap;
    stopAllSounds(); // changement d'état : l'effet précédent s'arrête
    cues.forEach((c) => playWwSound(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.phase, g.step, g.log.length]);

  // Chaque nouvelle phrase du narrateur est dite une fois ; une phrase déjà là au chargement n'est dite que si la phase vient de commencer.
  const lastN = useRef<number | null>(null);
  const n = g.narration?.n;
  useEffect(() => {
    if (n === undefined) return;
    const first = lastN.current === null;
    const fresh = !first || conn.serverNow() - g.startedAt < 4000;
    if (!first && n <= lastN.current!) return;
    lastN.current = n;
    stopVoice(); // nouvelle phrase = nouvel état : l'ancienne voix se tait
    if (fresh && voice && narration) say(narration, g.narration?.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  useEffect(() => { if (!voice) stopVoice(); }, [voice]);
  useEffect(() => stopVoice, []);
}
