import { NextResponse } from "next/server";
import { importTierList } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const payload = await request.json();
    const snapshot = await importTierList(payload);

    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error);
  }
}
