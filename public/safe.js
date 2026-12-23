// Links que vêm de fora (vaga, feed, prova de envio): só http(s) e mailto viram href. javascript:, data: e afins viram "".
export function safeUrl(u) {
  const s = String(u ?? "").trim();
  if (!s) return "";
  try {
    const x = new URL(s, globalThis.location?.href || "https://invalid.local/");
    return ["http:", "https:", "mailto:"].includes(x.protocol) ? x.href : "";
  } catch { return ""; }
}
