import { NextResponse } from "next/server";
import { deleteGame, updateGameTitle } from "@/lib/board-service";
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

export async function PATCH(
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
    const payload = (await request.json()) as { title?: unknown };

    if (typeof payload.title !== "string") {
      throw new Error("Потрібно передати назву гри.");
    }

    const { gameId } = await context.params;
    const title = await updateGameTitle(gameId, payload.title);

    return NextResponse.json({ title });
  } catch (error) {
    return createErrorResponse(error);
  }
}
