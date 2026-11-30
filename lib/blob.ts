import "server-only";

import { del, get, put } from "@vercel/blob";

export async function uploadCover(pathname: string, file: File, contentType: string) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("Vercel Blob is not configured.");
  }

  return put(pathname, file, {
    access: "private",
    addRandomSuffix: true,
    contentType,
  });
}

export async function getCover(url: string, ifNoneMatch?: string) {
  return get(url, { access: "private", ifNoneMatch });
}

export async function deleteCover(url: string) {
  await del(url);
}
