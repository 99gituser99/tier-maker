import { NextResponse } from "next/server";
import { uploadPicture } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function POST(request: Request) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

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
