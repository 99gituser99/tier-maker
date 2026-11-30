import { NextResponse } from "next/server";
import { exportTierList } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function GET(request: Request) {
  const authorization = requireApiSession(request);

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const payload = await exportTierList();

    return NextResponse.json(payload, {
      headers: {
        "Content-Disposition": `attachment; filename="tier-list-${new Date()
          .toISOString()
          .slice(0, 10)}.json"`,
      },
    });
  } catch (error) {
    return createErrorResponse(error, 500);
  }
}
