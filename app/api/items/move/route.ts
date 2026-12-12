import { NextResponse } from "next/server";
import { getBoardSnapshot, moveGame } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const payload = (await request.json()) as {
      gameId?: string;
      tierId?: string | null;
      position?: number;
    };

    if (typeof payload.gameId !== "string" || typeof payload.position !== "number") {
      throw new Error("Для переміщення потрібно передати `gameId` і `position`.");
    }

    await moveGame(payload.gameId, payload.tierId ?? null, payload.position);
    const snapshot = await getBoardSnapshot();

    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error);
  }
}
