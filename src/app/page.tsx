import { ScribeScreen } from "@/components/ScribeScreen";
import { paediatricFeverResult } from "@/lib/fixtures";

/**
 * Phase 1 renders the worked fixture and nothing else. No model is wired up
 * yet: the point of this phase is that the renderer, the provenance links and
 * the "not stated" treatment are real and can be judged before any API call can
 * hide behind them.
 */
export default function Home() {
  return <ScribeScreen result={paediatricFeverResult} />;
}
