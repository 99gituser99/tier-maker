import { NextResponse } from "next/server";
import { deleteGame } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function DELETE(
  _request: Request,
  context: {
    params: Promise<{
      gameId: string;
    }>;
  },
) {
  try {
    const { gameId } = await context.params;
    const snapshot = await deleteGame(gameId);

    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error);
  }
}
