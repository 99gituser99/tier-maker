import { NextResponse } from "next/server";
import { getBoardSnapshot } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function GET() {
  try {
    const snapshot = await getBoardSnapshot();
    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error, 500);
  }
}
