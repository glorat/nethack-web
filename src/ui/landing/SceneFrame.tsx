import { useState } from "preact/hooks";
import RUMORS from "../../../nethack/dat/rumors.tru?raw";
import { cookie, omens, rumors } from "../../port/omens";
import { Scene } from "./Scene";

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** A room on the first level, with today's omens and a rumor, and the hero's status once they've a name. */
export function SceneFrame({ hero, notes }: { hero: string | null; notes: boolean }) {
  const [messages] = useState(() => [...omens(new Date()), ...cookie(pick(rumors(RUMORS)))]);
  return (
    <section class="frame scene-frame" aria-labelledby="scene-title">
      <h2 class="frame-label" id="scene-title">
        The Dungeons of Doom, level 1
      </h2>
      <div class="scene-messages">
        {messages.map((m, i) => (
          <p key={i}>{m}</p>
        ))}
      </div>
      <div class="scene-map">
        <Scene notes={notes} />
      </div>
      <p class="scene-status" aria-hidden="true">
        {hero ? `${hero} the Evoker  ` : ""}St:10 Dx:14 Co:12 In:18 Wi:11 Ch:9 Neutral
        <br />
        Dlvl:1 $:0 HP:12(12) Pw:7(7) AC:9 Xp:1
      </p>
    </section>
  );
}
