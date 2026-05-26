import { NextResponse } from "next/server";
import { syncPicturesFromFilesystem } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST() {
  try {
    const snapshot = await syncPicturesFromFilesystem();
    return NextResponse.json(snapshot);
  } catch (error) {
    return createErrorResponse(error);
  }
}
