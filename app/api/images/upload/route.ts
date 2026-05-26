import { NextResponse } from "next/server";
import { uploadPicture } from "@/lib/board-service";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const snapshot = await uploadPicture(formData);

    return NextResponse.json(snapshot, {
      status: 201,
    });
  } catch (error) {
    return createErrorResponse(error);
  }
}
