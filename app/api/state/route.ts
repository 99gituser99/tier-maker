import { NextResponse } from "next/server";
import { getBoardSnapshot } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function GET(request: Request) {
  const authorization = requireApiSession(request);

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const snapshot = await getBoardSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error, 500);
  }
}
