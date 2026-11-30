import { TierBoard } from "@/components/tier-board";
import { hasPageSession } from "@/lib/auth";
import { getBoardSnapshot } from "@/lib/board-service";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await hasPageSession())) {
    redirect("/login");
  }

  const snapshot = await getBoardSnapshot();

  return <TierBoard initialSnapshot={snapshot} />;
}
