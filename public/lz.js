// Compressão LZ para guardar mais no localStorage (o mesmo formato do lz-string "compressToUTF16", sem dependência).
// Cada caractere de saída leva 15 bits (códigos 32 a 32799: nunca um "surrogate" solto, então o texto é válido
// para o localStorage e para o JSON). Texto de vaga, CV e carta em inglês cai para cerca de 1/3 do tamanho.
// Usado por public/local-api.js só quando os dados passam de ~1 M de caracteres (test/reliability-storage.test.js).
const BITS = 15, RESET = 1 << (BITS - 1), OFF = 32;

export function lzPack(str) {
  if (typeof str !== "string") return "";
  const dict = new Map(), fresh = new Set(), out = [];
  let w = "", enlarge = 2, size = 3, bits = 2, val = 0, pos = 0;
  const put = (v, n) => {
    for (let i = 0; i < n; i++) {
      val = (val << 1) | (v & 1); v >>= 1;
      if (pos === BITS - 1) { pos = 0; out.push(String.fromCharCode(val + OFF)); val = 0; } else pos++;
    }
  };
  const grow = () => { if (--enlarge === 0) { enlarge = 2 ** bits; bits++; } };
  const emit = () => {
    if (fresh.has(w)) {
      const c = w.charCodeAt(0);
      if (c < 256) { put(0, bits); put(c, 8); } else { put(1, bits); put(c, 16); }
      grow(); fresh.delete(w);
    } else put(dict.get(w), bits);
    grow();
  };
  for (let i = 0; i < str.length; i++) {
    const c = str.charAt(i);
    if (!dict.has(c)) { dict.set(c, size++); fresh.add(c); }
    const wc = w + c;
    if (dict.has(wc)) w = wc;
    else { emit(); dict.set(wc, size++); w = c; }
  }
  if (w !== "") emit();
  put(2, bits);
  for (;;) { val <<= 1; if (pos === BITS - 1) { out.push(String.fromCharCode(val + OFF)); break; } pos++; }
  return out.join("") + " ";
}

// Devolve o texto original, ou null se o dado estiver estragado (nunca lança erro).
export function lzUnpack(s) {
  if (typeof s !== "string") return null;
  if (!s) return "";
  const len = s.length, dict = [0, 1, 2], out = [];
  let index = 0, val = s.charCodeAt(index++) - OFF, posBit = RESET;
  const read = (n) => {
    let r = 0;
    for (let p = 0; p < n; p++) {
      const b = val & posBit;
      posBit >>= 1;
      if (posBit === 0) { posBit = RESET; val = s.charCodeAt(index++) - OFF; }
      if (b) r |= 1 << p;
    }
    return r;
  };
  let c;
  switch (read(2)) {
    case 0: c = String.fromCharCode(read(8)); break;
    case 1: c = String.fromCharCode(read(16)); break;
    case 2: return "";
    default: return null;
  }
  dict[3] = c;
  let w = c, size = 4, bits = 3, enlarge = 4;
  out.push(c);
  for (;;) {
    if (index > len) return null;
    let code = read(bits);
    if (code === 0 || code === 1) { dict[size++] = String.fromCharCode(read(code === 0 ? 8 : 16)); code = size - 1; enlarge--; }
    else if (code === 2) return out.join("");
    if (enlarge === 0) { enlarge = 2 ** bits; bits++; }
    let entry;
    if (code < size && typeof dict[code] === "string") entry = dict[code];
    else if (code === size) entry = w + w.charAt(0);
    else return null;
    out.push(entry);
    dict[size++] = w + entry.charAt(0);
    enlarge--;
    w = entry;
    if (enlarge === 0) { enlarge = 2 ** bits; bits++; }
  }
}
