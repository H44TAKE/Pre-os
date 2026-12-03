import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { montarPostos } from "../src/lib/aggregate";
import { unirRegioes } from "../src/lib/data";
import { coluna, linhasDaPlanilha, montarPlanilha, resumos, serialExcel } from "../src/lib/planilha";
import { montarTabela } from "../src/lib/tabela";
import type { DadosAbastecimento, SnapshotPrecos } from "../src/lib/types";

const ler = <T,>(p: string): T => JSON.parse(readFileSync(new URL(`../public/data/${p}`, import.meta.url), "utf8"));
const idx = ler<{ snapshots: string[] }>("precos/index.json");
const snap = unirRegioes(ler<SnapshotPrecos>(`precos/${idx.snapshots[idx.snapshots.length - 1]}.json`));
const dados = ler<DadosAbastecimento>("abastecimentos.json");
const tabela = montarTabela(montarPostos(snap, null, dados), dados.rows, snap.atualizadoEm);
const linhas = linhasDaPlanilha(tabela);
const partes = unzipSync(montarPlanilha(tabela, new Date(2026, 11, 3, 12, 0)));
const xml = (nome: string) => strFromU8(partes[nome]);

/** XML bem formado: cada tag aberta é fechada na ordem certa (os valores de atributo vêm escapados). */
function bemFormado(s: string): boolean {
  const pilha: string[] = [];
  for (const [tag] of s.matchAll(/<[^>]+>/g)) {
    if (tag.startsWith("<?") || tag.endsWith("/>")) continue;
    const nome = /^<\/?([^\s>]+)/.exec(tag)![1];
    if (tag.startsWith("</")) {
      if (pilha.pop() !== nome) return false;
    } else pilha.push(nome);
  }
  return pilha.length === 0;
}

describe("auxiliares", () => {
  it("letras das colunas e datas do Excel", () => {
    expect([coluna(0), coluna(13), coluna(25), coluna(26), coluna(27)]).toEqual(["A", "N", "Z", "AA", "AB"]);
    expect(serialExcel("2000-01-01")).toBe(36526);
    expect(serialExcel("2026-12-03")).toBe(46359);
  });
});

describe("linhas da planilha", () => {
  it("um posto por linha, na ordem da página", () => {
    const daPagina = tabela.estados.flatMap((e) => e.grupos.flatMap((g) => g.linhas.map((l) => l.posto.nome)));
    expect(linhas.map((l) => l.posto).sort()).toEqual([...daPagina].sort());
    expect(linhas.map((l) => l.estado)).toEqual(tabela.estados.flatMap((e) => e.grupos.flatMap((g) => g.linhas.map(() => e.nome))));
  });
  it("o mais barato de cada BR tem posição 1 e diferença zero", () => {
    for (const l of linhas) {
      const daBR = linhas.filter((x) => x.uf === l.uf && x.br === l.br);
      const menor = Math.min(...daBR.map((x) => x.s10));
      expect(l.acima).toBeCloseTo(l.s10 - menor, 5);
      expect(l.posicao === 1).toBe(l.s10 === menor);
    }
  });
  it("resumo por estado soma todos os postos", () => {
    const { porEstado, porBR } = resumos(linhas);
    expect(porEstado.reduce((s, r) => s + r.postos, 0)).toBe(linhas.length);
    expect(porBR.reduce((s, r) => s + r.postos, 0)).toBe(linhas.length);
    for (const r of [...porEstado, ...porBR]) expect(r.menor <= r.media && r.media <= r.maior).toBe(true);
  });
});

describe("arquivo .xlsx", () => {
  it("tem todas as partes, e todo XML é bem formado", () => {
    for (const p of ["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/tables/table1.xml", "xl/charts/chart3.xml"]) expect(partes[p], p).toBeDefined();
    for (const [nome, bytes] of Object.entries(partes)) expect(bemFormado(strFromU8(bytes)), nome).toBe(true);
  });
  it("a tabela do Excel cobre o cabeçalho e todos os postos", () => {
    const ult = 5 + linhas.length;
    expect(xml("xl/tables/table1.xml")).toContain(`ref="A5:N${ult}"`);
    expect(xml("xl/worksheets/sheet1.xml").match(/<row /g)).toHaveLength(4 + linhas.length);
    expect(xml("xl/charts/chart1.xml")).toContain(`'Tabela S-10'!$I$6:$I$${ult}`);
    expect(xml("xl/charts/chart1.xml")).toContain('<c:plotVisOnly val="1"/>');
  });
  it("os nomes das colunas da tabela batem com o cabeçalho da aba", () => {
    const nomes = [...xml("xl/tables/table1.xml").matchAll(/tableColumn id="\d+" name="([^"]+)"/g)].map((m) => m[1]);
    const linha5 = /<row r="5"[^>]*>(.*?)<\/row>/.exec(xml("xl/worksheets/sheet1.xml"))![1];
    expect([...linha5.matchAll(/<t xml:space="preserve">([^<]*)<\/t>/g)].map((m) => m[1])).toEqual(nomes);
  });
});
