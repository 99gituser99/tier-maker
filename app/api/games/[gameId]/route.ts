import { NextResponse } from "next/server";
import { deleteGame } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function DELETE(
  request: Request,
  context: {
    params: Promise<{
      gameId: string;
    }>;
  },
) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const { gameId } = await context.params;
    const snapshot = await deleteGame(gameId);

    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error);
  }
}
