import { TierBoard } from "@/components/tier-board";
import { getBoardSnapshot } from "@/lib/board-service";

export const dynamic = "force-dynamic";

export default async function Home() {
  const snapshot = await getBoardSnapshot();

  return <TierBoard initialSnapshot={snapshot} />;
}
