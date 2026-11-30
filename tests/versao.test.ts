import { describe, expect, it } from "vitest";
import { assinaturaDosAssets, versaoMudou } from "../src/lib/versao";

const html = (js: string, css: string) =>
  `<!doctype html><html><head><link rel="stylesheet" crossorigin href="/assets/${css}"><script type="module" crossorigin src="/assets/${js}"></script></head><body></body></html>`;

describe("assinaturaDosAssets", () => {
  it("lista os arquivos do build, ordenados e sem repetição", () => {
    const a = assinaturaDosAssets(html("index-AAA.js", "index-111.css"));
    expect(a).toBe("/assets/index-111.css|/assets/index-AAA.js");
    expect(assinaturaDosAssets(html("index-AAA.js", "index-111.css") + html("index-AAA.js", "index-111.css"))).toBe(a);
  });
  it("ignora o que não é do build", () => {
    expect(assinaturaDosAssets('<script src="https://cdn.exemplo.com/x.js"></script><img src="/brand/gota.png">')).toBe("");
  });
});

describe("versaoMudou", () => {
  it("só é verdadeiro quando as duas assinaturas existem e são diferentes", () => {
    const antiga = assinaturaDosAssets(html("index-AAA.js", "index-111.css"));
    const nova = assinaturaDosAssets(html("index-BBB.js", "index-111.css"));
    expect(versaoMudou(antiga, nova)).toBe(true);
    expect(versaoMudou(antiga, antiga)).toBe(false);
    expect(versaoMudou("", nova)).toBe(false); // desenvolvimento: sem /assets/ na página
    expect(versaoMudou(antiga, "")).toBe(false); // resposta sem assets (erro, página de manutenção)
  });
});
