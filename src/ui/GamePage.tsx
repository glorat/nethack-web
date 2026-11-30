import { useState } from "preact/hooks";
import { type GameMode, headOf } from "../port/site-pages";
import { App } from "./App";
import { useTitle } from "./title";

// the ASCII map's last resort for characters its font lacks, fetched once the map asks for it; the map redraws when it comes
// beyond ASCII only, which every monospace font draws, so a machine without the map's usual fonts doesn't fetch it for plain text
document.fonts.add(new FontFace("JuliaMono", `url("${import.meta.env.BASE_URL}fonts/JuliaMono-Regular.ttf")`, { unicodeRange: "U+0080-10FFFF" }));

/** The game, or watching a finished one. */
export function GamePage({ mode, page }: { mode: GameMode; page: "play" | "watch" }) {
  useTitle(headOf(mode, page).title);
  const [handedOver, setHandedOver] = useState<string>();
  return <App key={handedOver === undefined ? "played" : "replayed"} handedOver={handedOver} onReplay={setHandedOver} />;
}
