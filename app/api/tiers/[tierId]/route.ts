import { NextResponse } from "next/server";
import { deleteTier, renameTier } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function PATCH(
  request: Request,
  context: {
    params: Promise<{
      tierId: string;
    }>;
  },
) {
  try {
    const { tierId } = await context.params;
    const payload = (await request.json()) as { name?: string };

    if (typeof payload.name !== "string") {
      throw new Error("Для перейменування рівня потрібно передати назву.");
    }

    const tier = await renameTier(tierId, payload.name);
    return NextResponse.json(tier);
  } catch (error) {
    return createErrorResponse(error);
  }
}

export async function DELETE(
  _request: Request,
  context: {
    params: Promise<{
      tierId: string;
    }>;
  },
) {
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
