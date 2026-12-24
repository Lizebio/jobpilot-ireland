// Formulário traduzido pelo idioma do navegador (quem usa o Chrome em português vê "Nome", "Sobrenome", "Telefone"...).
// O botão Preencher (page.js) precisa achar os mesmos campos e continuar deixando para a pessoa salário, nascimento e gênero.
// Uso: node test/e2e/forms-idiomas.mjs   (precisa do Playwright, como os outros e2e)
import { openForm, ok, done, closeAll, PROFILE, FILES } from "./forms-lib.mjs";

const URL_ = "https://www.irishjobs.ie/apply/123";
const t = await openForm({ url: URL_, fixture: "idiomas.html", storage: { profile: { ...PROFILE, location: "Cork, Ireland" }, pending: { url: URL_, at: Date.now(), title: "Barista", cv: FILES.cv, cvName: FILES.cvName } } });
const p = t.page;
await p.waitForFunction(() => document.getElementById("a1").value, null, { timeout: 10000 }).catch(() => {});
const v = (id) => p.evaluate((i) => document.getElementById(i).value, id);
ok(await v("a1") === "Mariana" && await v("a2") === "Costa", "pt: 'Nome' + 'Sobrenome' = primeiro nome e sobrenome");
ok(await v("a3") === PROFILE.email && await v("a4") === PROFILE.phone, "pt: e-mail e telefone");
ok(await v("a5") === "Cork, Ireland", "pt: cidade");
ok(await v("a6") === "Ireland", "pt: país de residência");
ok(await v("a7") === "" && await v("a8") === "" && await v("a10") === "", "pt: salário, nascimento e gênero ficam para a pessoa");
ok(await p.evaluate(() => document.getElementById("a9").files?.[0]?.name) === FILES.cvName, "pt: currículo anexado");
ok(await v("b1") === "Mariana Costa" && await v("b2") === PROFILE.email && await v("b3") === PROFILE.phone, "es: nombre completo, correo y teléfono");
ok(await v("b4") === "", "es: '¿Cómo te enteraste?' fica para a pessoa");
ok(t.outside.length === 0 && t.errs.length === 0, `nada saiu para a internet, sem erro (${t.errs.join(" | ")})`);
await closeAll();
done();
