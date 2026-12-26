import { ScribeScreen } from "@/components/ScribeScreen";
import { SAMPLES } from "@/lib/samples";

/**
 * The page opens on a worked sample. The samples are rendered on the server
 * from output captured earlier, so the first thing anyone sees costs no
 * credits and cannot fail; only a consultation they bring themselves reaches
 * the model.
 */
export default function Home() {
  return <ScribeScreen samples={SAMPLES} />;
}
