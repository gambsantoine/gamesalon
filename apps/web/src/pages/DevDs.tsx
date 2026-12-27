import { useState } from "react";
import { Button, ChoiceCard, Choices, PlayerList, Prompt, SecretCard, Screen, StatusBar, useLayout, type ChoiceState } from "../ds";

/** /dev/ds : catalogue du design system, chaque composant au pire cas (pseudo de 15 « M », question de 100 caractères, choix de 30). */
const PLAYERS = ["M".repeat(15), "Capucine", "Alexandre-Louis", "Zoé", "Pneumonoultram", "Léa", "Maximilien", "Bartholomé le"].map((pseudo, i) => ({ playerId: `p${i}`, pseudo, avatar: ["renard", "panda", "lion", "koala", "chat", "ours", "lapin", "tigre"][i]! }));
const Q100 = "Dans quel film de 1999 un hacker découvre-t-il que le monde qui l’entoure n’est qu’une simulation ?";
const CH = ["Le théorème de Pythagore", "M".repeat(30), "Oui", "Rira bien qui rira le premier"];

export function DevDs() {
  const layout = useLayout();
  const [st, setSt] = useState<ChoiceState>("idle");
  return (
    <div style={{ minHeight: "100dvh", background: "#0F0B24", color: "#F6F3FF", padding: 12, display: "grid", gap: 24 }}>
      <p className="ds-t-small" style={{ margin: 0 }}>Design system · disposition : <b>{layout}</b></p>
      <section style={{ height: "80dvh", display: "flex" }}>
        <Screen code="4F5U4" roomLabel="Room" title="Undercover · Tour 2" corners={2}
          tools={<Button variant="icon" aria-label="Son">♪</Button>}
          foot={<><Button variant="ghost">Passer</Button><Button>Valider ›</Button></>}>
          <Prompt text={Q100} />
          <Choices>{CH.map((c, i) => <ChoiceCard key={i} text={c} state={i === 1 ? st : "idle"} onClick={() => setSt(st === "idle" ? "picked" : st === "picked" ? "right" : "idle")} />)}</Choices>
          <PlayerList players={PLAYERS} markIds={new Set(["p1", "p3"])} focusId="p2" offIds={new Set(["p5"])} />
          <SecretCard hold="Maintiens pour voir ton mot" label="Ton mot" value="Café" />
          <StatusBar>4/8 ont répondu</StatusBar>
        </Screen>
      </section>
    </div>
  );
}
