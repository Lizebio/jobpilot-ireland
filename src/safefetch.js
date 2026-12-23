// Busca de página externa a pedido da pessoa (importar vaga por link), sem alcançar a rede interna.
// O IP é conferido na hora de conectar (vale contra DNS que muda), cada redirecionamento é conferido de novo
// e o corpo tem teto de tamanho.
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";

const blocked = new net.BlockList();
for (const [a, p] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]) blocked.addSubnet(a, p, "ipv4");
for (const [a, p] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96], ["2001:db8::", 32]]) blocked.addSubnet(a, p, "ipv6");

/** IP que não pode ser alcançado a partir do servidor (privado, loopback, link-local, reservado). */
export function isBlockedIp(ip) {
  const fam = net.isIP(ip);
  if (!fam) return true;
  if (fam === 6) {
    const m = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4 dentro de IPv6
    if (m) return blocked.check(m[1], "ipv4");
  }
  return blocked.check(ip, fam === 4 ? "ipv4" : "ipv6");
}

const blockedErr = () => Object.assign(new Error("Endereço não permitido"), { code: "EBLOCKED" });
const guardedLookup = (isBlocked) => (host, opts, cb) => {
  dns.lookup(host, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isBlocked(a.address))) return cb(blockedErr());
    if (opts?.all) cb(null, addrs); else cb(null, addrs[0].address, addrs[0].family);
  });
};

function checkUrl(u, isBlocked) {
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw blockedErr();
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && isBlocked(host)) throw blockedErr();
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host.replace(/\.$/, ""))) throw blockedErr();
}

function once(u, { headers, timeoutMs, maxBytes, isBlocked }) {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.get(u, { headers: { ...headers, "Accept-Encoding": "gzip, deflate, br" }, lookup: guardedLookup(isBlocked), timeout: timeoutMs, agent: false }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve({ redirect: res.headers.location, status: res.statusCode }); }
      const enc = String(res.headers["content-encoding"] || "").toLowerCase();
      const body = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
      const chunks = []; let size = 0, done = false;
      const finish = () => { if (done) return; done = true; resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, text: Buffer.concat(chunks).toString("utf8") }); };
      body.on("data", (c) => {
        if (done) return;
        size += c.length; chunks.push(c);
        if (size >= maxBytes) { finish(); req.destroy(); } // o resto da página não interessa
      });
      body.on("end", finish);
      body.on("error", (e) => (done ? null : reject(e)));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

/** GET com até `maxRedirects` saltos, cada um conferido. Devolve { ok, status, text, url }. */
export async function safeGet(url, { headers = {}, timeoutMs = 15000, maxBytes = 3_000_000, maxRedirects = 4, isBlocked = isBlockedIp } = {}) {
  let u = new URL(url);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    checkUrl(u, isBlocked);
    const r = await once(u, { headers, timeoutMs, maxBytes, isBlocked });
    if (!r.redirect) return { ...r, url: u.href };
    u = new URL(r.redirect, u);
  }
  throw Object.assign(new Error("Redirecionamentos demais"), { code: "EREDIRECT" });
}
