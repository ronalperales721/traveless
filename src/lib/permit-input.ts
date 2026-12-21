export const maxPermitBytes = 5 * 1024 * 1024;
export function validPermitDate(value: string | null) {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "1900-01-01" &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function validPermitBytes(bytes: Uint8Array, mime: string) {
  if (!bytes.length || bytes.length > maxPermitBytes) return false;
  const signature = mime === "application/pdf" ? [37,80,68,70,45] :
    mime === "image/png" ? [137,80,78,71,13,10,26,10] :
      mime === "image/jpeg" ? [255,216,255] : null;
  return signature !== null && signature.every((byte,index) => bytes[index] === byte);
}
export async function boundedBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  return bytes;
}
