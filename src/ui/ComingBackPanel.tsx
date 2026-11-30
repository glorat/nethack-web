import { comingBackHint, comingBackShare, comingBackTurn } from "../port/coming-back";
import type { ComingBack } from "../protocol";

export function ComingBackPanel({ progress, online }: { progress: ComingBack; online: boolean }) {
  const share = comingBackShare(progress);
  const hint = comingBackHint(progress, online);
  return (
    <div class="dialog coming-back">
      <div class="dialog-title" id="coming-back-title" role="status">
        Returning to your game
      </div>
      <div class="meter-bar" role="progressbar" aria-labelledby="coming-back-title" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}>
        <div class="meter-fill" style={{ width: `${share}%` }} />
      </div>
      <div class="coming-back-turn">{comingBackTurn(progress)}</div>
      {hint ? <p class="hint">{hint}</p> : null}
    </div>
  );
}
