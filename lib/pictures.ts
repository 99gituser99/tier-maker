import { promises as fs } from "node:fs";
import path from "node:path";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);

export const picturesDirectory = path.join(process.cwd(), "pictures");

export function isSupportedPictureFile(filename: string) {
  return IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase());
}

export async function listPictureFiles() {
  const entries = await fs.readdir(picturesDirectory, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isFile() && isSupportedPictureFile(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) =>
      left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }),
    );
}

export function createDefaultTitleFromFilename(filename: string) {
  const stem = path.basename(filename, path.extname(filename));
  const normalized = stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

  if (!normalized) {
    return filename;
  }

  if (/^\d+$/.test(normalized)) {
    return normalized;
  }

  return normalized.replace(/\b\w/g, (character) => character.toUpperCase());
}

export function sanitizeFilename(filename: string) {
  if (!filename) {
    return null;
  }

  const normalized = path.basename(filename).trim();

  if (
    !normalized ||
    normalized.includes("..") ||
    normalized.includes("/") ||
    normalized.includes("\\") ||
    !isSupportedPictureFile(normalized)
  ) {
    return null;
  }

  return normalized;
}

export function getImageContentType(filename: string) {
  const extension = path.extname(filename).toLowerCase();

  switch (extension) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}
