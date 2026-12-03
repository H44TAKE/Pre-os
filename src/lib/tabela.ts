/**
 * Tabela do S-10 para os caminhoneiros: por estado e, dentro do estado, por BR, do mais barato ao mais caro.
 *
 * O preço de cada posto é o mais novo entre:
 *  - o da tabela de preços (mapa "Onde comprar" da Ticketlog, com a data em que o posto informou o valor), e
 *  - o do último abastecimento de Diesel S-10 Comum da frota nesse posto (relatórios de abastecimento).
 * No mesmo dia vale o do mapa. Preço da tabela sem data (portal/PDF) perde para qualquer abastecimento.
 */
import type { Abastecimento, Posto } from "./types";
import { accentFold } from "./match";

export const SERVICO_S10 = "DIESEL S-10 COMUM";
/** Preço mais velho que isso (em dias) não entra na tabela. */
export const MAX_DIAS = 30;
/** Mais velho que isso: a data aparece em destaque. */
export const AVISO_DIAS = 7;
/** Postos em avenida (endereço sem "BR"): BR mais próxima, pela cidade (maiúsculas, sem acento). */
export const BR_DA_CIDADE: Record<string, string> = {
  "VITORIA DA CONQUISTA": "BR 116",
  "MONTES CLAROS": "BR 135",
};
export const OUTRAS = "Outras BRs";
const NOMES_ESTADOS: Record<string, string> = { AL: "Alagoas", BA: "Bahia", ES: "Espírito Santo", MG: "Minas Gerais", TO: "Tocantins" };

export type FontePreco = "mapa" | "abastecimento" | "tabela";

export interface PrecoDatado {
  s10: number;
  /** YYYY-MM-DD; null = sem data conhecida */
  data: string | null;
  fonte: FontePreco;
}
export interface LinhaTabela extends PrecoDatado {
  posto: Posto;
}
export interface GrupoBR {
  titulo: string;
  linhas: LinhaTabela[];
  menor: number;
  maior: number;
}
export interface EstadoTabela {
  sigla: string;
  nome: string;
  total: number;
  grupos: GrupoBR[];
}
export interface Tabela {
  /** data mais recente entre os preços e os abastecimentos (referência para a idade dos preços) */
  referencia: string;
  estados: EstadoTabela[];
  /** postos com preço mais velho que MAX_DIAS, deixados de fora */
  foraPorIdade: string[];
  /** postos cuja BR não deu para descobrir (foram para "Outras BRs") */
  semBR: string[];
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
}

/** "BR 116", "BR 050"... a partir do endereço; posto em avenida usa a BR da cidade; null se não souber. */
export function brDoPosto(p: Pick<Posto, "rodovia" | "cidade">): string | null {
  const m = /\bBR[\s-]*(\d{2,3})\b/i.exec(p.rodovia ?? "");
  if (m) return `BR ${m[1].padStart(3, "0")}`;
  return BR_DA_CIDADE[accentFold(p.cidade ?? "").toUpperCase().trim()] ?? null;
}

/** Último abastecimento de S-10 Comum de cada posto do histórico (chave = estabKey). */
export function ultimosAbastecimentosS10(rows: Abastecimento[]): Map<string, Abastecimento> {
  const ult = new Map<string, Abastecimento>();
  for (const r of rows) {
    if (r.servico !== SERVICO_S10 || !(r.valor > 0)) continue;
    const atual = ult.get(r.estabKey);
    const chave = `${r.dataISO} ${r.hora ?? ""}`;
    if (!atual || chave >= `${atual.dataISO} ${atual.hora ?? ""}`) ult.set(r.estabKey, r);
  }
  return ult;
}

/** O preço mais novo entre o da tabela (mapa/portal) e o do último abastecimento; null se não houver nenhum. */
export function precoMaisRecente(p: Pick<Posto, "s10" | "s10Data" | "s10Fonte">, ultimo: Abastecimento | undefined): PrecoDatado | null {
  const daTabela: PrecoDatado | null = p.s10 !== null ? { s10: p.s10, data: p.s10Data, fonte: p.s10Fonte === "ticketlog" ? "mapa" : "tabela" } : null;
  const doAbast: PrecoDatado | null = ultimo ? { s10: ultimo.valor, data: ultimo.dataISO, fonte: "abastecimento" } : null;
  if (!doAbast) return daTabela;
  if (!daTabela || !daTabela.data) return doAbast;
  return doAbast.data! > daTabela.data ? doAbast : daTabela;
}

/** BRs com mais postos primeiro; as de um posto só (e os sem BR) juntas em "Outras BRs" no fim. */
export function agruparPorBR(linhas: LinhaTabela[]): GrupoBR[] {
  const porBR = new Map<string, LinhaTabela[]>();
  for (const l of linhas) {
    const br = brDoPosto(l.posto) ?? OUTRAS;
    porBR.set(br, [...(porBR.get(br) ?? []), l]);
  }
  const porTitulo = (a: [string, LinhaTabela[]], b: [string, LinhaTabela[]]) => a[0].localeCompare(b[0], "pt-BR");
  const principais = [...porBR].filter(([br, ls]) => br !== OUTRAS && ls.length > 1).sort((a, b) => b[1].length - a[1].length || porTitulo(a, b));
  const sozinhas = [...porBR].filter(([br, ls]) => br === OUTRAS || ls.length === 1).sort(porTitulo);
  const grupos = principais.length && sozinhas.length >= 2 ? [...principais, [OUTRAS, sozinhas.flatMap(([, ls]) => ls)] as [string, LinhaTabela[]]] : [...principais, ...sozinhas];
  return grupos.map(([titulo, ls]) => {
    const ordenadas = [...ls].sort((a, b) => a.s10 - b.s10 || a.posto.nome.localeCompare(b.posto.nome, "pt-BR"));
    return { titulo, linhas: ordenadas, menor: ordenadas[0].s10, maior: ordenadas[ordenadas.length - 1].s10 };
  });
}

/** Monta a tabela com os postos da tabela de preços (os "fora da tabela" não têm estado nem rodovia). */
export function montarTabela(postos: Posto[], rows: Abastecimento[], atualizadoEm: string): Tabela {
  const ultimos = ultimosAbastecimentosS10(rows);
  const doHistorico = [...ultimos.values()].map((r) => r.dataISO).sort();
  const referencia = [atualizadoEm, doHistorico[doHistorico.length - 1] ?? ""].sort()[1] || atualizadoEm;

  const porEstado = new Map<string, LinhaTabela[]>();
  const foraPorIdade: string[] = [];
  const semBR: string[] = [];
  for (const p of postos) {
    if (p.foraDaTabela || !p.regiaoSigla) continue;
    const preco = precoMaisRecente(p, p.histKey ? ultimos.get(p.histKey) : undefined);
    if (!preco) continue;
    if (preco.data && diasEntre(preco.data, referencia) > MAX_DIAS) {
      foraPorIdade.push(p.nome);
      continue;
    }
    if (!brDoPosto(p)) semBR.push(p.nome);
    porEstado.set(p.regiaoSigla, [...(porEstado.get(p.regiaoSigla) ?? []), { ...preco, posto: p }]);
  }

  const estados = [...porEstado]
    .map(([sigla, linhas]) => ({ sigla, nome: NOMES_ESTADOS[sigla] ?? linhas[0].posto.regiaoNome ?? sigla, total: linhas.length, grupos: agruparPorBR(linhas) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return { referencia, estados, foraPorIdade: foraPorIdade.sort(), semBR: semBR.sort() };
}

/** Verde (mais barato do grupo) até laranja/vermelho (R$ 1,00 ou mais acima do mais barato). */
export function corDoPreco(valor: number, menor: number): string {
  const frac = Math.min(1, Math.max(0, valor - menor));
  return `hsl(${145 - Math.round(120 * frac)} 70% 38%)`;
}
