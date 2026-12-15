import type { Bindings } from "../models/db";

type SigningSecrets = Pick<Bindings, "JWT_SECRET" | "AGENT_SECRET">;
const encoder = new TextEncoder();
const registrationLifetimeMs = 24 * 60 * 60 * 1000;

function getSigningSecret(env: SigningSecrets, name: keyof SigningSecrets): string {
  const secret = env[name];
  if (typeof secret !== "string" || !/^[0-9a-f]{64}$/.test(secret)) {
    throw new Error(`${name} 未配置或格式错误，请使用 openssl rand -hex 32 生成密钥`);
  }
  if (env.JWT_SECRET === env.AGENT_SECRET) {
    throw new Error("JWT_SECRET 和 AGENT_SECRET 必须使用不同的密钥");
  }
  return secret;
}

export function getJwtSecret(env: SigningSecrets): string {
  return getSigningSecret(env, "JWT_SECRET");
}

function getAgentKey(env: SigningSecrets): Promise<CryptoKey> {
  const secret = getSigningSecret(env, "AGENT_SECRET");
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function generateToken(env: SigningSecrets): Promise<string> {
  const key = await getAgentKey(env);
  const nonce = crypto.getRandomValues(new Uint8Array(16));
  const baseToken = `lunaprobe_${Date.now().toString(36)}_${toHex(nonce)}`;
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(baseToken));
  return `${baseToken}.${toHex(new Uint8Array(signature))}`;
}

// 仅在首次注册时调用。已注册的 Agent 使用数据库保存的令牌。
export async function verifyToken(
  token: string,
  env: SigningSecrets
): Promise<{ valid: boolean; message?: string }> {
  const match = /^(lunaprobe_([0-9a-z]{1,11})_[0-9a-f]{32})\.([0-9a-f]{64})$/.exec(token);
  if (!match) {
    return { valid: false, message: "令牌格式无效" };
  }

  const [, baseToken, timestamp, signatureHex] = match;
  const signature = new Uint8Array(32);
  for (let i = 0; i < signature.length; i++) {
    signature[i] = parseInt(signatureHex.slice(i * 2, i * 2 + 2), 16);
  }

  const key = await getAgentKey(env);
  const valid = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(baseToken));
  if (!valid) {
    return { valid: false, message: "令牌签名无效" };
  }

  const age = Date.now() - parseInt(timestamp, 36);
  if (age < 0 || age >= registrationLifetimeMs) {
    return { valid: false, message: "注册令牌已过期，请在面板重新生成" };
  }
  return { valid: true };
}
