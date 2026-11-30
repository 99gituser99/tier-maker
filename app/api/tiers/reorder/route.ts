import { NextResponse } from "next/server";
import { reorderTiers } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const payload = (await request.json()) as { tierIds?: string[] };

    if (!Array.isArray(payload.tierIds)) {
      throw new Error("Для зміни порядку рівнів потрібно передати `tierIds`.");
    }

    await reorderTiers(payload.tierIds);

    return NextResponse.json({
      ok: true,
    });
  } catch (error) {
    return createErrorResponse(error);
  }
}
