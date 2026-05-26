import { NextResponse } from "next/server";
import { createTier } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  try {
    const payload = (await request.json()) as { name?: string };
    const tier = await createTier(payload.name);

    return NextResponse.json(tier, {
      status: 201,
    });
  } catch (error) {
    return createErrorResponse(error);
  }
}
