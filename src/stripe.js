import crypto from "node:crypto";

// Confere o cabeçalho Stripe-Signature (t=...,v1=...) de um webhook: HMAC-SHA256 de "t.payload".
export function verifyStripeSignature(payload, header, secret, toleranceSec = 300) {
  const items = (header || "").split(",").map((p) => p.trim().split("="));
  const t = items.find(([k]) => k === "t")?.[1];
  const sigs = items.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || !secret) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

// Para testes: gera um cabeçalho válido.
export function signStripePayload(payload, secret, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
}
