import { NextResponse } from "next/server";

export function createErrorResponse(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "Неочікувана помилка сервера.";

  return NextResponse.json(
    {
      error: message,
    },
    {
      status,
    },
  );
}
