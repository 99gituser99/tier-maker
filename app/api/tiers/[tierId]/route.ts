import { NextResponse } from "next/server";
import { deleteTier, updateTier } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function PATCH(
  request: Request,
  context: {
    params: Promise<{
      tierId: string;
    }>;
  },
) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const { tierId } = await context.params;
    const payload = (await request.json()) as { name?: string; color?: string };

    if (typeof payload.name !== "string") {
      throw new Error("Для перейменування рівня потрібно передати назву.");
    }

    const current = await updateTier(tierId, payload.name, payload.color ?? "#475569");
    return NextResponse.json(current);
  } catch (error) {
    return createErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: {
    params: Promise<{
      tierId: string;
    }>;
  },
) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const { tierId } = await context.params;
    await deleteTier(tierId);

    return NextResponse.json({
      ok: true,
    });
  } catch (error) {
    return createErrorResponse(error);
  }
}
