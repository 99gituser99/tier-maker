import { NextResponse } from "next/server";
import { getCover } from "@/lib/blob";
import { getGameCoverUrl } from "@/lib/board-service";
import { requireApiSession } from "@/lib/auth";
import { createErrorResponse } from "@/lib/route-utils";

export async function GET(
  request: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const authorization = requireApiSession(request);

  if ("error" in authorization) {
    return authorization.error;
  }

  try {
    const { filename: gameId } = await context.params;

    if (!gameId) {
      return NextResponse.json({ error: "РќРµРєРѕСЂРµРєС‚РЅР° РЅР°Р·РІР° С„Р°Р№Р»Сѓ." }, { status: 400 });
    }

    const coverUrl = await getGameCoverUrl(gameId);

    if (!coverUrl) {
      return NextResponse.json({ error: "Р—РѕР±СЂР°Р¶РµРЅРЅСЏ РЅРµ Р·РЅР°Р№РґРµРЅРѕ." }, { status: 404 });
    }

    const cover = await getCover(coverUrl, request.headers.get("if-none-match") ?? undefined);

    if (!cover) {
      return NextResponse.json({ error: "Р—РѕР±СЂР°Р¶РµРЅРЅСЏ РЅРµ Р·РЅР°Р№РґРµРЅРѕ." }, { status: 404 });
    }

    const cacheHeaders = {
      "Cache-Control": "private, no-cache",
      ETag: cover.blob.etag,
    };

    if (cover.statusCode === 304) {
      return new NextResponse(null, { status: 304, headers: cacheHeaders });
    }

    return new NextResponse(cover.stream, {
      headers: {
        "Content-Type": cover.blob.contentType,
        "Content-Length": String(cover.blob.size),
        ...cacheHeaders,
      },
    });
  } catch (error) {
    return createErrorResponse(error, 500);
  }
}
