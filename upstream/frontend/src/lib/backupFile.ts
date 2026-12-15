// v1: 文件标识 + 16 字节盐 + 12 字节 IV + AES-GCM 密文（含认证标签）。
const encoder = new TextEncoder();
const magic = encoder.encode("LunaProbe:1\n");
const headerLength = magic.length + 16 + 12;
export const maxFileBytes = 128 * 1024 * 1024;

async function deriveKey(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    key, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

export async function encryptBackup(data: unknown, password: string) {
  const bytes = encoder.encode(JSON.stringify(data));
  if (bytes.length + headerLength + 16 > maxFileBytes) throw new Error("backup.tooLarge");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: magic }, key, bytes
  );
  return new Blob([magic, salt, iv, encrypted], { type: "application/octet-stream" });
}

export async function decryptBackup(file: Blob, password: string): Promise<unknown> {
  if (file.size > maxFileBytes) throw new Error("backup.tooLarge");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length <= headerLength + 16 || !magic.every((byte, i) => bytes[i] === byte)) {
    throw new Error("backup.invalid");
  }
  const salt = bytes.slice(magic.length, magic.length + 16);
  const iv = bytes.slice(magic.length + 16, headerLength);
  const key = await deriveKey(password, salt);
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: magic }, key, bytes.subarray(headerLength)
    );
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error("backup.decryptError");
  }
}
