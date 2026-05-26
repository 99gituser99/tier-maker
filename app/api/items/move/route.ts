import { NextResponse } from "next/server";
import { moveGame } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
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

    return NextResponse.json({
      ok: true,
    });
  } catch (error) {
    return createErrorResponse(error);
  }
}
