import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getImageContentType, picturesDirectory, sanitizeFilename } from "@/lib/pictures";
import { createErrorResponse } from "@/lib/route-utils";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{
      filename: string;
    }>;
  },
) {
  try {
    const { filename } = await context.params;
    const safeFilename = sanitizeFilename(decodeURIComponent(filename));

    if (!safeFilename) {
      return NextResponse.json(
        {
          error: "Некоректна назва файлу.",
        },
        {
          status: 400,
        },
      );
    }

    const filePath = path.join(picturesDirectory, safeFilename);
    const file = await fs.readFile(filePath);

    return new NextResponse(file, {
      headers: {
        "Content-Type": getImageContentType(safeFilename),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json(
        {
          error: "Зображення не знайдено.",
        },
        {
          status: 404,
        },
      );
    }

    return createErrorResponse(error, 500);
  }
}
