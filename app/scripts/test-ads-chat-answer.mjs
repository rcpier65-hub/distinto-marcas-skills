import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import ts from "typescript";

const source = readFileSync(
  new URL("../components/ads/chat-answer.tsx", import.meta.url),
  "utf8",
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  },
});
const components = {};
new Function("exports", "require", outputText)(
  components,
  createRequire(import.meta.url),
);
function answer(text) {
  return load(
    renderToStaticMarkup(createElement(components.ChatAnswer, { text })),
  );
}

const $ = answer(`## Borrador de la campaña
- **Objetivo:** Ventas
- **Anuncios:** AD 1 y AD 5
  - *En revisión*

### Qué falta confirmar
1. ¿Incluimos pausados?
2. ¿Optimizamos por **conversaciones**?

| Anuncio | Ventas |
| --- | ---: |
| AD 1 | 8 |

> Datos de prueba

Primera línea
Segunda línea`);
assert.equal($("h3").text(), "Borrador de la campaña");
assert.equal($("h4").text(), "Qué falta confirmar");
assert.equal($("ul > li > strong").first().text(), "Objetivo:");
assert.equal($("ul ul em").text(), "En revisión");
assert.equal($("ol li").length, 2);
assert.equal($("ol strong").text(), "conversaciones");
assert.equal($("thead th").length, 2);
assert.equal($("tbody td").last().text(), "8");
assert.match($("tbody td").last().attr("style"), /text-align:right/);
assert.equal($("blockquote").text(), "Datos de prueba");
assert.equal($("p br").length, 1);
assert.doesNotMatch($(".ads-answer-body").text(), /##|\*\*/);

const links =
  answer(`[Sitio](https://example.org) [Inseguro](javascript:alert(1)) [Datos](data:text/html,test)
![foto](https://example.org/photo.jpg)

<img src=x onerror=alert(1)>

~~~html
<script>texto</script>
~~~`);
assert.equal(links("a").length, 1);
assert.equal(links("a").attr("href"), "https://example.org");
assert.match(links("a").attr("rel"), /noopener/);
assert.equal(links("script, img, iframe, [onerror]").length, 0);
assert.equal(links("pre code").text(), "<script>texto</script>");
assert.equal(answer("Ya está listo.")("p").text(), "Ya está listo.");
console.log(
  "PASS Ads · estructura de respuestas, tablas, enlaces y texto sin formato",
);
