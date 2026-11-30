import { createSignedOutResponse, requireApiSession } from "@/lib/auth";

export async function POST(request: Request) {
  const authorization = requireApiSession(request, { csrf: true });

  if ("error" in authorization) {
    return authorization.error;
  }

  return createSignedOutResponse();
}
