import { createHash } from "node:crypto";
export const MAX_ORIGINAL_PDF_BYTES = 10 * 1024 * 1024;
/** @param {Uint8Array} bytes */
export function inspectOriginalPdf(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 16 || bytes.length > MAX_ORIGINAL_PDF_BYTES)
    throw new Error("Original PDF must be nonempty and at most 10 MB.");
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/.test(buffer.subarray(0,16).toString("ascii")))
    throw new Error("Invalid PDF header.");
  // A missing end marker typically indicates an interrupted upload.
  // This is a byte-integrity check, not a PDF malware scanner or parser.
  if (!/%%EOF[\x00\t\n\f\r ]*$/.test(buffer.subarray(Math.max(0,buffer.length-2048)).toString("latin1")))
    throw new Error("PDF appears incomplete.");
  return { sha256:createHash("sha256").update(buffer).digest("hex"), size:bytes.length };
}
