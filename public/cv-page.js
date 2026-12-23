// Só usado na versão estática (GitHub Pages): monta o CV/carta a partir dos dados do navegador.
import { renderCV, renderLetter } from "./render.js";
import { getApplication } from "./local-api.js";
const q = new URLSearchParams(location.search);
const { app, profile } = getApplication(Number(q.get("id")));
let html = "<p style='font-family:sans-serif'>Candidatura não encontrada neste navegador.</p>";
if (app && q.get("kind") === "letter" && app.cover_letter) html = renderLetter(app.cover_letter, profile, app.job);
else if (app?.cv_data) html = renderCV(app.cv_data, profile, q.get("template") || undefined);
document.open(); document.write(html); document.close();
