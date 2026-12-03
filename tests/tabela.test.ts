import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { montarPostos } from "../src/lib/aggregate";
import { unirRegioes } from "../src/lib/data";
import { agruparPorBR, brDoPosto, fmtKm, localNaBR, montarTabela, OUTRAS, precoMaisRecente, SERVICO_S10, ultimosAbastecimentosS10, type LinhaTabela } from "../src/lib/tabela";
import type { Abastecimento, DadosAbastecimento, Posto, SnapshotPrecos } from "../src/lib/types";

const ler = <T,>(p: string): T => JSON.parse(readFileSync(new URL(`../public/data/${p}`, import.meta.url), "utf8"));

const abast = (dataISO: string, valor: number, estabKey = "A", hora = "10:00:00", servico = SERVICO_S10): Abastecimento => ({
  dataISO, servico, valor, estabKey, estabNome: estabKey, hora, motorista: null, quantidade: 100, valorTotal: valor * 100,
});

const posto = (nome: string, extra: Partial<Posto> = {}): Posto => ({
  id: nome, nome, regiaoSigla: "BA", regiaoNome: "Bahia", cidade: "Itatim", rodovia: "BR 116 / KM 1", bandeira: "BR",
  s500: 8, s10: 6.5, deltaS10: null, histKey: nome, foraDaTabela: false, s10Fonte: "ticketlog", s10Data: "2026-11-28", ...extra,
});

describe("brDoPosto", () => {
  it("lê a BR do endereço, com zero à esquerda", () => {
    expect(brDoPosto({ rodovia: "BR 116 / KM 484", cidade: "X" })).toBe("BR 116");
    expect(brDoPosto({ rodovia: "ROD BR 116", cidade: "X" })).toBe("BR 116");
    expect(brDoPosto({ rodovia: "BR-50 / KM 193", cidade: "X" })).toBe("BR 050");
    expect(brDoPosto({ rodovia: "BR 381 (Fernão Dias) / KM 816", cidade: "X" })).toBe("BR 381");
  });
  it("posto em avenida usa a BR da cidade", () => {
    expect(brDoPosto({ rodovia: "Av. Anel do Contorno / N°1000", cidade: "Vitória da Conquista" })).toBe("BR 116");
    expect(brDoPosto({ rodovia: "Av. Dr. Mário Tourinho / KM 13", cidade: "Montes Claros" })).toBe("BR 135");
    expect(brDoPosto({ rodovia: "Rua Qualquer", cidade: "Outra Cidade" })).toBeNull();
  });
});

describe("localNaBR", () => {
  it("lê o km do endereço, com vírgula e sem a palavra KM", () => {
    expect(localNaBR({ rodovia: "BR 116 / KM 484", cidade: "X" })).toEqual({ br: "BR 116", km: 484, kmAproximado: false });
    expect(localNaBR({ rodovia: "BR 135 / KM 385,5", cidade: "X" }).km).toBe(385.5);
    expect(localNaBR({ rodovia: "BR 116 / 290", cidade: "X" }).km).toBe(290);
    expect(localNaBR({ rodovia: "BR 381 (Fernão Dias) / KM 816", cidade: "X" }).km).toBe(816);
    expect(localNaBR({ rodovia: "ROD BR 116", cidade: "X" })).toEqual({ br: "BR 116", km: null, kmAproximado: false });
  });
  it("posto em avenida fica na altura da BR na cidade (o km da avenida não conta)", () => {
    expect(localNaBR({ rodovia: "Av. Dr. Mário Tourinho / KM 13", cidade: "Montes Claros" })).toEqual({ br: "BR 135", km: 385.5, kmAproximado: true });
    expect(localNaBR({ rodovia: "Av. Anel do Contorno / N°1000", cidade: "Vitória da Conquista" })).toEqual({ br: "BR 116", km: 835, kmAproximado: true });
    expect(localNaBR({ rodovia: "Rua Qualquer", cidade: "Outra Cidade" })).toEqual({ br: null, km: null, kmAproximado: false });
  });
  it("mostra o km", () => {
    expect([fmtKm({ km: 154, kmAproximado: false }), fmtKm({ km: 385.5, kmAproximado: false }), fmtKm({ km: 835, kmAproximado: true }), fmtKm({ km: null, kmAproximado: false })]).toEqual(["154", "385,5", "≈835", "—"]);
  });
});

describe("precoMaisRecente", () => {
  const p = { s10: 6.5, s10Data: "2026-11-28", s10Fonte: "ticketlog" as const };
  it("usa o abastecimento quando ele é mais novo que o mapa", () => {
    expect(precoMaisRecente(p, abast("2026-11-30", 6.4))).toEqual({ s10: 6.4, data: "2026-11-30", fonte: "abastecimento" });
  });
  it("usa o mapa quando ele é mais novo", () => {
    expect(precoMaisRecente(p, abast("2026-11-20", 6.9))).toEqual({ s10: 6.5, data: "2026-11-28", fonte: "mapa" });
  });
  it("no mesmo dia vale o mapa", () => {
    expect(precoMaisRecente(p, abast("2026-11-28", 6.9))?.fonte).toBe("mapa");
  });
  it("preço da tabela sem data perde para o abastecimento", () => {
    expect(precoMaisRecente({ s10: 6.7, s10Data: null, s10Fonte: null }, abast("2026-11-24", 7.37))).toEqual({ s10: 7.37, data: "2026-11-24", fonte: "abastecimento" });
    expect(precoMaisRecente({ s10: 6.7, s10Data: null, s10Fonte: null }, undefined)).toEqual({ s10: 6.7, data: null, fonte: "tabela" });
  });
  it("sem preço na tabela, usa o abastecimento; sem nenhum dos dois, null", () => {
    expect(precoMaisRecente({ s10: null, s10Data: null, s10Fonte: null }, abast("2026-11-24", 7))?.fonte).toBe("abastecimento");
    expect(precoMaisRecente({ s10: null, s10Data: null, s10Fonte: null }, undefined)).toBeNull();
  });
});

describe("ultimosAbastecimentosS10", () => {
  it("pega o último S-10 Comum de cada posto, pela data e hora", () => {
    const ult = ultimosAbastecimentosS10([
      abast("2026-11-29", 6.5, "A", "08:00:00"),
      abast("2026-11-29", 6.6, "A", "18:00:00"),
      abast("2026-11-28", 6.1, "A", "23:00:00"),
      abast("2026-11-30", 9.9, "A", "10:00:00", "ARLA 32"),
      abast("2026-11-27", 6.2, "B"),
    ]);
    expect(ult.get("A")?.valor).toBe(6.6);
    expect(ult.get("B")?.valor).toBe(6.2);
  });
});

describe("agruparPorBR", () => {
  const linha = (nome: string, s10: number, rodovia: string, cidade = "X"): LinhaTabela => ({ s10, data: "2026-11-28", fonte: "mapa", ...localNaBR({ rodovia, cidade }), posto: posto(nome, { rodovia, cidade }) });
  it("ordena as BRs pelo número de postos e junta as de um posto só em 'Outras BRs'", () => {
    const g = agruparPorBR([
      linha("A", 6.5, "BR 116 / KM 530"), linha("B", 6.2, "BR 116 / KM 154"), linha("C", 6.3, "BR 101 / KM 294"), linha("D", 6.4, "BR 101 / KM 179"),
      linha("E", 6.1, "BR 116 / KM 443"), linha("F", 6.9, "BR 324 / KM 12"), linha("G", 6.6, "BR 242 / KM 740"),
    ]);
    expect(g.map((x) => x.titulo)).toEqual(["BR 116", "BR 101", OUTRAS]);
    expect([g[0].menor, g[0].maior]).toEqual([6.1, 6.5]);
  });
  it("dentro da BR, segue o km (não o preço); sem km vai para o fim", () => {
    const g = agruparPorBR([linha("A", 6.5, "BR 116 / KM 530"), linha("Sem km", 6.0, "ROD BR 116"), linha("B", 6.9, "BR 116 / KM 154"), linha("E", 6.1, "BR 116 / KM 443")]);
    expect(g[0].linhas.map((l) => l.posto.nome)).toEqual(["B", "E", "A", "Sem km"]);
  });
  it("posto em avenida entra na altura da BR na cidade", () => {
    const g = agruparPorBR([linha("MOC 135", 6.78, "BR 135 / KM 385,5"), linha("Flash", 6.68, "BR 135 / KM 642"), linha("MOC", 6.7, "Av. Dr. Mário Tourinho / KM 13", "Montes Claros"), linha("Papa", 6.6, "BR 135 / KM 100")]);
    expect(g[0].linhas.map((l) => l.posto.nome)).toEqual(["Papa", "MOC", "MOC 135", "Flash"]);
  });
  it("em 'Outras BRs', vai pela BR e depois pelo km", () => {
    const g = agruparPorBR([linha("A", 6.5, "BR 116 / KM 1"), linha("B", 6.2, "BR 116 / KM 2"), linha("F", 6.9, "BR 324 / KM 12"), linha("G", 6.6, "BR 242 / KM 740")]);
    expect(g[1].linhas.map((l) => l.posto.nome)).toEqual(["G", "F"]);
  });
  it("estado com uma BR só de um posto mantém o nome da BR", () => {
    expect(agruparPorBR([linha("A", 6.88, "BR 101")]).map((x) => x.titulo)).toEqual(["BR 101"]);
  });
  it("uma BR de um posto só, ao lado de uma BR grande, não vira 'Outras BRs'", () => {
    expect(agruparPorBR([linha("A", 6.5, "BR 116"), linha("B", 6.2, "BR 116"), linha("C", 6.3, "BR 101")]).map((x) => x.titulo)).toEqual(["BR 116", "BR 101"]);
  });
});

describe("montarTabela", () => {
  it("deixa de fora preço com mais de 30 dias e os postos fora da tabela", () => {
    const t = montarTabela(
      [posto("Novo"), posto("Velho", { s10Data: "2026-09-01", histKey: null }), posto("Fora", { foraDaTabela: true, regiaoSigla: null })],
      [abast("2026-11-30", 6.4, "Novo")],
      "2026-12-02",
    );
    expect(t.referencia).toBe("2026-12-02");
    expect(t.foraPorIdade).toEqual(["Velho"]);
    expect(t.estados).toHaveLength(1);
    expect(t.estados[0].grupos[0].linhas.map((l) => [l.posto.nome, l.s10, l.fonte])).toEqual([["Novo", 6.4, "abastecimento"]]);
  });
});

describe("dados reais", () => {
  const idx = ler<{ snapshots: string[] }>("precos/index.json");
  const snap = unirRegioes(ler<SnapshotPrecos>(`precos/${idx.snapshots[idx.snapshots.length - 1]}.json`));
  const dados = ler<DadosAbastecimento>("abastecimentos.json");
  const t = montarTabela(montarPostos(snap, null, dados), dados.rows, snap.atualizadoEm);
  it("todo posto da tabela de preços entra uma vez só (ou fica de fora pela idade)", () => {
    const nomes = t.estados.flatMap((e) => e.grupos.flatMap((g) => g.linhas.map((l) => l.posto.nome)));
    const totalTabela = snap.regioes.reduce((s, r) => s + r.postos.filter((p) => p.s10 !== null).length, 0);
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(nomes.length + t.foraPorIdade.length).toBe(totalTabela);
  });
  it("todo posto tem BR (nenhum cai em 'Outras BRs' por falta de BR)", () => {
    expect(t.semBR).toEqual([]);
  });
  it("cada BR segue o km, e o menor e o maior preço do grupo batem com as linhas", () => {
    for (const e of t.estados)
      for (const g of e.grupos) {
        if (g.titulo !== OUTRAS) {
          const kms = g.linhas.map((l) => l.km ?? Infinity);
          expect(kms).toEqual([...kms].sort((a, b) => a - b));
        }
        expect([g.menor, g.maior]).toEqual([Math.min(...g.linhas.map((l) => l.s10)), Math.max(...g.linhas.map((l) => l.s10))]);
      }
  });
  it("todo posto na BR tem km (só o Euclides da Cunha, sem km no endereço, fica sem)", () => {
    const semKm = t.estados.flatMap((e) => e.grupos.flatMap((g) => g.linhas.filter((l) => l.km === null).map((l) => l.posto.nome)));
    expect(semKm.filter((n) => !/euclides/i.test(n))).toEqual([]);
  });
});
