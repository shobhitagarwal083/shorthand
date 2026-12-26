import { ScribeScreen } from "@/components/ScribeScreen";
import { paediatricFeverResult } from "@/lib/fixtures";

/**
 * The page opens on the worked sample. It is rendered on the server from a
 * fixture, so the first thing anyone sees costs no credits and cannot fail;
 * only a transcript they paste themselves reaches the model.
 */
export default function Home() {
  return <ScribeScreen sample={paediatricFeverResult} />;
}
