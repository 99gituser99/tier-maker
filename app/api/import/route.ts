import { NextResponse } from "next/server";
import { importTierList } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const snapshot = await importTierList(payload);

    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error);
  }
}
