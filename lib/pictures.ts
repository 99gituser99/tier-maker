import { promises as fs } from "node:fs";
import path from "node:path";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);
// Vercel Functions accept request bodies up to 4.5 MB; keep room for multipart framing.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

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

export async function validatePictureUpload(file: File) {
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Image file size is invalid.");
  }

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  const isJpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const gifHeader = String.fromCharCode(...bytes.slice(0, 6));
  const isGif = bytes.length >= 6 && (gifHeader === "GIF87a" || gifHeader === "GIF89a");
  const isWebp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  const actualType = isPng
    ? "image/png"
    : isJpeg
      ? "image/jpeg"
      : isGif
        ? "image/gif"
        : isWebp
          ? "image/webp"
          : null;

  if (!actualType || (file.type && file.type !== actualType)) {
    throw new Error("Unsupported image type.");
  }

  return actualType;
}
