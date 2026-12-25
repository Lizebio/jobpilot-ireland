// Nota do perfil fora da tela (public/screen-profile.js): a avaliação do CV (src/review.js) leva ~250 ms num celular
// barato e travava a abertura do Perfil. Aqui ela roda em paralelo; a tela abre na hora e a nota chega logo depois.
// Recebe { id, profile, market, full }. Devolve { id, score, pt, rev? } (rev só quando full: aba "Nota do perfil").
import { reviewCV, draftEnglishBullets } from "./review.js";

self.onmessage = ({ data: { id, profile, market, full } }) => {
  try {
    const rev = reviewCV({ profile, market: market || undefined });
    const pt = draftEnglishBullets?.(profile)?.length || 0;
    self.postMessage({ id, score: rev.score, pt, rev: full ? rev : undefined });
  } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
};
