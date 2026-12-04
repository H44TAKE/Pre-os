/**
 * Planilha do Excel (.xlsx) da Tabela S-10, com o mesmo conteúdo da página:
 *  - aba "Tabela S-10": todos os postos (estado, BR, km...), em tabela do Excel com filtro em todas as colunas, cores
 *    no preço e, ao lado, um gráfico do preço por posto que acompanha o filtro (o Excel só desenha as linhas visíveis);
 *  - aba "Resumo": menor, média e maior preço por estado e por BR, com gráficos;
 *  - aba "Média por posto": o preço médio pago em cada posto nos abastecimentos de S-10 da frota (a mesma média do
 *    site), com menor, maior, quantos abastecimentos e o preço atual ao lado, e um gráfico que acompanha o filtro.
 *
 * Um .xlsx é um zip de arquivos XML. Ele é montado aqui à mão porque as bibliotecas de planilha que rodam no
 * navegador não fazem gráficos.
 */
import { strToU8, zipSync } from "fflate";
import { buildAgg } from "./aggregate";
import { diasEntre, SERVICO_S10, type FontePreco, type Tabela } from "./tabela";
import type { Abastecimento } from "./types";

export const NOME_FONTE: Record<FontePreco, string> = {
  mapa: "Mapa Ticketlog",
  abastecimento: "Último abastecimento",
  tabela: "Tabela (sem data)",
};

export interface LinhaPlanilha {
  estado: string;
  uf: string;
  br: string;
  km: number | null;
  kmAproximado: boolean;
  posto: string;
  cidade: string;
  endereco: string;
  bandeira: string;
  s10: number;
  /** quanto este posto está acima do mais barato da mesma BR, no mesmo estado */
  acima: number;
  /** 1 = o mais barato da BR (empates dividem a posição) */
  posicao: number;
  data: string | null;
  dias: number | null;
  fonte: string;
}

export interface ResumoGrupo {
  rotulo: string;
  estado: string;
  br: string | null;
  postos: number;
  menor: number;
  media: number;
  maior: number;
  maisBarato: string;
}

const SEM_BR = "sem BR";

/** As linhas da planilha, na mesma ordem da página (estado, BR, km). */
export function linhasDaPlanilha(tabela: Tabela): LinhaPlanilha[] {
  const linhas: LinhaPlanilha[] = [];
  for (const e of tabela.estados) {
    const doEstado = e.grupos.flatMap((g) => g.linhas);
    const precosPorBR = new Map<string, number[]>();
    for (const l of doEstado) precosPorBR.set(l.br ?? SEM_BR, [...(precosPorBR.get(l.br ?? SEM_BR) ?? []), l.s10]);
    for (const l of doEstado) {
      const daBR = precosPorBR.get(l.br ?? SEM_BR)!;
      linhas.push({
        estado: e.nome,
        uf: e.sigla,
        br: l.br ?? SEM_BR,
        km: l.km,
        kmAproximado: l.kmAproximado,
        posto: l.posto.nome,
        cidade: l.posto.cidade ?? "",
        endereco: l.posto.rodovia ?? "",
        bandeira: l.posto.bandeira ?? "",
        s10: l.s10,
        acima: Math.round((l.s10 - Math.min(...daBR)) * 100) / 100,
        posicao: 1 + daBR.filter((v) => v < l.s10).length,
        data: l.data,
        dias: l.data ? diasEntre(l.data, tabela.referencia) : null,
        fonte: NOME_FONTE[l.fonte],
      });
    }
  }
  return linhas;
}

function resumir(rotulo: string, estado: string, br: string | null, ls: LinhaPlanilha[]): ResumoGrupo {
  const precos = ls.map((l) => l.s10);
  const menor = Math.min(...precos);
  return {
    rotulo,
    estado,
    br,
    postos: ls.length,
    menor,
    media: Math.round((precos.reduce((a, b) => a + b, 0) / precos.length) * 1000) / 1000,
    maior: Math.max(...precos),
    maisBarato: ls.filter((l) => l.s10 === menor).map((l) => l.posto).join(", "),
  };
}

/** Resumo por estado e por estado + BR (as BRs em ordem de número). */
export function resumos(linhas: LinhaPlanilha[]): { porEstado: ResumoGrupo[]; porBR: ResumoGrupo[] } {
  const agrupar = (chave: (l: LinhaPlanilha) => string) => {
    const m = new Map<string, LinhaPlanilha[]>();
    for (const l of linhas) m.set(chave(l), [...(m.get(chave(l)) ?? []), l]);
    return m;
  };
  const porEstado = [...agrupar((l) => l.estado)].map(([estado, ls]) => resumir(estado, estado, null, ls));
  const porBR = [...agrupar((l) => `${l.uf}|${l.br}`)]
    .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
    .map(([, ls]) => resumir(`${ls[0].uf} · ${ls[0].br}`, ls[0].estado, ls[0].br, ls));
  porBR.sort((a, b) => porEstado.findIndex((e) => e.estado === a.estado) - porEstado.findIndex((e) => e.estado === b.estado));
  return { porEstado, porBR };
}

export interface MediaPosto {
  estado: string;
  uf: string;
  br: string;
  km: number | null;
  posto: string;
  cidade: string;
  /** média simples dos preços pagos (a mesma do site: Histórico e Comparar) */
  media: number;
  menor: number;
  maior: number;
  abastecimentos: number;
  litros: number | null;
  primeiro: string;
  ultimo: string;
  /** o preço da aba "Tabela S-10" */
  atual: number;
  /** atual menos a média: negativo = hoje está mais barato que a média */
  diferenca: number;
}

export interface MediasPorPosto {
  medias: MediaPosto[];
  /** postos da tabela sem nenhum abastecimento de S-10 no histórico */
  semHistorico: string[];
  /** período do histórico de S-10 (AAAA-MM-DD) */
  de: string | null;
  ate: string | null;
}

/** Preço médio pago em cada posto da tabela, nos abastecimentos de Diesel S-10 Comum da frota; mesma ordem da página. */
export function mediasPorPosto(tabela: Tabela, rows: Abastecimento[]): MediasPorPosto {
  const agg = new Map(buildAgg(rows, SERVICO_S10).map((a) => [a.key, a] as const));
  const datas = rows.filter((r) => r.servico === SERVICO_S10 && r.valor > 0).map((r) => r.dataISO).sort();
  const medias: MediaPosto[] = [];
  const semHistorico: string[] = [];
  for (const e of tabela.estados)
    for (const l of e.grupos.flatMap((g) => g.linhas)) {
      const a = l.posto.histKey ? agg.get(l.posto.histKey) : undefined;
      if (!a) {
        semHistorico.push(l.posto.nome);
        continue;
      }
      const litros = a.records.reduce((s, r) => s + (r.quantidade ?? 0), 0);
      medias.push({
        estado: e.nome,
        uf: e.sigla,
        br: l.br ?? SEM_BR,
        km: l.km,
        posto: l.posto.nome,
        cidade: l.posto.cidade ?? "",
        media: Math.round(a.avg * 1000) / 1000,
        menor: a.min,
        maior: a.max,
        abastecimentos: a.count,
        litros: litros > 0 ? Math.round(litros * 100) / 100 : null,
        primeiro: a.records[0].dataISO,
        ultimo: a.records[a.records.length - 1].dataISO,
        atual: l.s10,
        diferenca: Math.round((l.s10 - a.avg) * 1000) / 1000,
      });
    }
  return { medias, semHistorico: semHistorico.sort((x, y) => x.localeCompare(y, "pt-BR")), de: datas[0] ?? null, ate: datas[datas.length - 1] ?? null };
}

// ---------------------------------------------------------------- XML

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 0 -> A, 25 -> Z, 26 -> AA */
export function coluna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Data AAAA-MM-DD no número de série do Excel (dias desde 30/12/1899). */
export function serialExcel(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

// estilos (índices de cellXfs em styles.xml)
const E_MOEDA = 1;
const E_DATA = 2;
const E_TITULO = 3;
const E_NOTA = 4;
const E_CABECALHO = 5;
const E_SUBTITULO = 6;
const E_INTEIRO = 7;

type Valor = string | number | null | { data: string };

function celula(ref: string, v: Valor, estilo = 0): string {
  const s = estilo ? ` s="${estilo}"` : "";
  if (v === null || v === "") return estilo ? `<c r="${ref}"${s}/>` : "";
  if (typeof v === "number") return `<c r="${ref}"${s}><v>${v}</v></c>`;
  if (typeof v === "object") return `<c r="${ref}" s="${E_DATA}"><v>${serialExcel(v.data)}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

function linha(r: number, valores: Valor[], estilos: number[] = [], extra = ""): string {
  return `<row r="${r}"${extra}>${valores.map((v, i) => celula(`${coluna(i)}${r}`, v, estilos[i] ?? 0)).join("")}</row>`;
}

interface DefTabela {
  id: number;
  nome: string;
  colunas: string[];
  /** primeira linha (a do cabeçalho), 1-based */
  linha: number;
  linhas: number;
}

const refTabela = (t: DefTabela) => `A${t.linha}:${coluna(t.colunas.length - 1)}${t.linha + Math.max(t.linhas, 1)}`;

function xmlTabela(t: DefTabela, estilo: string): string {
  const ref = refTabela(t);
  return (
    CAB +
    `<table xmlns="${NS}" id="${t.id}" name="${t.nome}" displayName="${t.nome}" ref="${ref}" totalsRowShown="0">` +
    `<autoFilter ref="${ref}"/><tableColumns count="${t.colunas.length}">` +
    t.colunas.map((c, i) => `<tableColumn id="${i + 1}" name="${esc(c)}"/>`).join("") +
    `</tableColumns><tableStyleInfo name="${estilo}" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`
  );
}

interface Serie {
  nome: string;
  /** célula com o nome da série */
  refNome: string;
  refCategorias: string;
  categorias: string[];
  refValores: string;
  valores: number[];
  cor: string;
}

interface DefGrafico {
  titulo: string;
  /** barras deitadas (true) ou colunas em pé */
  deitado: boolean;
  series: Serie[];
  minimo: number;
  rotulos: boolean;
}

const MOEDA_GRAFICO = "&quot;R$ &quot;0.00";

function texto(sz: number, negrito = false): string {
  return `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}"${negrito ? ' b="1"' : ""}/></a:pPr><a:endParaRPr lang="pt-BR"/></a:p></c:txPr>`;
}

function xmlGrafico(g: DefGrafico): string {
  const series = g.series
    .map(
      (s, i) =>
        `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>` +
        `<c:tx><c:strRef><c:f>${esc(s.refNome)}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(s.nome)}</c:v></c:pt></c:strCache></c:strRef></c:tx>` +
        `<c:spPr><a:solidFill><a:srgbClr val="${s.cor}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>` +
        (g.rotulos
          ? `<c:dLbls><c:numFmt formatCode="${MOEDA_GRAFICO}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${texto(g.series.length > 1 ? 700 : 800)}` +
            `<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
          : "") +
        `<c:cat><c:strRef><c:f>${esc(s.refCategorias)}</c:f><c:strCache><c:ptCount val="${s.categorias.length}"/>` +
        s.categorias.map((c, j) => `<c:pt idx="${j}"><c:v>${esc(c)}</c:v></c:pt>`).join("") +
        `</c:strCache></c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${esc(s.refValores)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${s.valores.length}"/>` +
        s.valores.map((v, j) => `<c:pt idx="${j}"><c:v>${v}</c:v></c:pt>`).join("") +
        `</c:numCache></c:numRef></c:val></c:ser>`,
    )
    .join("");
  const legenda = g.series.length > 1 ? `<c:legend><c:legendPos val="b"/><c:overlay val="0"/>${texto(900)}</c:legend>` : "";
  return (
    CAB +
    `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS_R}">` +
    `<c:roundedCorners val="0"/><c:chart>` +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1300" b="1"/></a:pPr><a:r><a:rPr lang="pt-BR" sz="1300" b="1"/><a:t>${esc(g.titulo)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    `<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>` +
    `<c:barChart><c:barDir val="${g.deitado ? "bar" : "col"}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}` +
    `<c:gapWidth val="${g.series.length > 1 ? 60 : 35}"/><c:axId val="5001"/><c:axId val="5002"/></c:barChart>` +
    `<c:catAx><c:axId val="5001"/><c:scaling><c:orientation val="${g.deitado ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/>` +
    `<c:axPos val="${g.deitado ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/>` +
    `<c:tickLblPos val="low"/>${texto(900)}<c:crossAx val="5002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
    `<c:valAx><c:axId val="5002"/><c:scaling><c:orientation val="minMax"/><c:min val="${g.minimo}"/></c:scaling><c:delete val="0"/>` +
    `<c:axPos val="${g.deitado ? "b" : "l"}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9E3DC"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>` +
    `<c:numFmt formatCode="${MOEDA_GRAFICO}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${texto(900)}` +
    `<c:crossAx val="5001"/><c:crosses val="${g.deitado ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>` +
    `</c:plotArea>${legenda}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`
  );
}

interface Ancora {
  /** colunas e linhas 0-based */
  col1: number;
  lin1: number;
  col2: number;
  lin2: number;
}

/** Desenho com os gráficos de uma aba. "absolute": filtrar a tabela (esconder linhas) não amassa o gráfico. */
function xmlDesenho(ancoras: Ancora[]): string {
  const frames = ancoras
    .map(
      (a, i) =>
        `<xdr:twoCellAnchor editAs="absolute">` +
        `<xdr:from><xdr:col>${a.col1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.lin1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
        `<xdr:to><xdr:col>${a.col2}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${a.lin2}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
        `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Gráfico ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
        `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>` +
        `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rId${i + 1}"/></a:graphicData></a:graphic>` +
        `</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`,
    )
    .join("");
  return (
    CAB +
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS_R}">${frames}</xdr:wsDr>`
  );
}

function rels(itens: [tipo: string, alvo: string][]): string {
  return (
    CAB +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    itens.map(([tipo, alvo], i) => `<Relationship Id="rId${i + 1}" Type="${tipo}" Target="${alvo}"/>`).join("") +
    `</Relationships>`
  );
}

interface DefAba {
  larguras: number[];
  linhas: string[];
  congelar?: number;
  formatacao?: string;
  /** quantas tabelas e desenho (as relações: rId1 = desenho, rId2.. = tabelas) */
  tabelas: number;
  selecionada?: boolean;
}

function xmlAba(a: DefAba): string {
  const pane = a.congelar
    ? `<pane ySplit="${a.congelar}" topLeftCell="A${a.congelar + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${a.congelar + 1}" sqref="A${a.congelar + 1}"/>`
    : "";
  return (
    CAB +
    `<worksheet xmlns="${NS}" xmlns:r="${NS_R}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    `<sheetViews><sheetView showGridLines="0"${a.selecionada ? ' tabSelected="1"' : ""} workbookViewId="0">${pane}</sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/><cols>` +
    a.larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("") +
    `</cols><sheetData>${a.linhas.join("")}</sheetData>${a.formatacao ?? ""}` +
    `<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
    `<drawing r:id="rId1"/><tableParts count="${a.tabelas}">` +
    Array.from({ length: a.tabelas }, (_, i) => `<tablePart r:id="rId${i + 2}"/>`).join("") +
    `</tableParts></worksheet>`
  );
}

const ESTILOS =
  CAB +
  `<styleSheet xmlns="${NS}">` +
  `<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$ &quot;#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>` +
  `<fonts count="5"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="16"/><color rgb="FF14532D"/><name val="Calibri"/><family val="2"/></font><font><i/><sz val="10"/><color rgb="FF5B6F63"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="12"/><color rgb="FF14532D"/><name val="Calibri"/><family val="2"/></font></fonts>` +
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` +
  `<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
  `<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `<dxfs count="2"><dxf><font><b/><color rgb="FFD9730D"/></font></dxf><dxf><font><b/><color rgb="FF15803D"/></font></dxf></dxfs>` +
  `<tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/></styleSheet>`;

const COLUNAS_TABELA = [
  "Estado",
  "BR",
  "KM",
  "Km aproximado",
  "Posto",
  "Cidade",
  "Endereço",
  "Bandeira",
  "Diesel S-10 (R$)",
  "Acima do mais barato da BR (R$)",
  "Posição na BR (preço)",
  "Preço de",
  "Dias",
  "Fonte",
];
const COLUNAS_ESTADO = ["Estado", "Postos", "Menor (R$)", "Média (R$)", "Maior (R$)", "Mais barato"];
// as duas tabelas do resumo com as mesmas colunas (Estado e BR no fim da tabela por BR, para filtrar)
const COLUNAS_BR = ["Trecho", "Postos", "Menor (R$)", "Média (R$)", "Maior (R$)", "Mais barato", "Estado", "BR"];
const COLUNAS_MEDIA = [
  "Estado",
  "BR",
  "KM",
  "Posto",
  "Cidade",
  "Preço médio pago (R$)",
  "Menor pago (R$)",
  "Maior pago (R$)",
  "Abastecimentos",
  "Litros",
  "Primeiro",
  "Último",
  "Preço atual (R$)",
  "Atual menos a média (R$)",
];
const ABA_TABELA = "Tabela S-10";
const ABA_RESUMO = "Resumo";
const ABA_MEDIA = "Média por posto";
const VERDE = "17A34A";
const AZUL = "2F6FB5";
const LARANJA = "E07B24";

const ref = (aba: string, col: number, l1: number, l2 = l1) => `'${aba}'!$${coluna(col)}$${l1}${l2 !== l1 ? `:$${coluna(col)}$${l2}` : ""}`;
/** Eixo dos gráficos começa um pouco abaixo do menor preço (de 20 em 20 centavos), para as diferenças aparecerem. */
const piso = (menor: number) => Math.max(0, Math.floor((menor - 0.2) * 5) / 5);

const fmtData = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function fmtDataHora(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Monta o arquivo .xlsx (bytes). */
export function montarPlanilha(tabela: Tabela, abastecimentos: Abastecimento[], agora = new Date()): Uint8Array {
  const linhas = linhasDaPlanilha(tabela);
  const { porEstado, porBR } = resumos(linhas);
  const [d, m, a] = [tabela.referencia.slice(8, 10), tabela.referencia.slice(5, 7), tabela.referencia.slice(0, 4)];
  const menorGeral = linhas.length ? Math.min(...linhas.map((l) => l.s10)) : 6;

  // ---- aba 1: a tabela
  const t1: DefTabela = { id: 1, nome: "TabelaS10", colunas: COLUNAS_TABELA, linha: 5, linhas: linhas.length };
  const prim = t1.linha + 1;
  const ult = t1.linha + Math.max(linhas.length, 1);
  const aba1 = [
    linha(1, [`Diesel S-10 · Rede HG · preços de ${d}/${m}/${a}`], [E_TITULO], ' ht="24" customHeight="1"'),
    linha(2, [`Preço mais recente de cada posto: o do mapa “Onde comprar” da Ticketlog ou o do último abastecimento da frota. Gerado em ${fmtDataHora(agora)}.`], [E_NOTA]),
    linha(3, ["Use as setas do cabeçalho para filtrar (estado, BR, bandeira, fonte...) ou ordenar. O gráfico ao lado mostra só os postos que passam no filtro. Km aproximado = posto em avenida, na altura da BR na cidade."], [E_NOTA]),
    linha(t1.linha, COLUNAS_TABELA, COLUNAS_TABELA.map(() => E_CABECALHO), ' ht="46" customHeight="1"'),
    ...linhas.map((l, i) =>
      linha(
        prim + i,
        [l.estado, l.br, l.km, l.kmAproximado ? "Sim" : "", l.posto, l.cidade, l.endereco, l.bandeira, l.s10, l.acima, l.posicao, l.data ? { data: l.data } : null, l.dias, l.fonte],
        [0, 0, 0, 0, 0, 0, 0, 0, E_MOEDA, E_MOEDA],
      ),
    ),
  ];
  const formatacao1 =
    `<conditionalFormatting sqref="I${prim}:I${ult}"><cfRule type="colorScale" priority="1"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/>` +
    `<color rgb="FF63BE7B"/><color rgb="FFFFEB84"/><color rgb="FFF8696B"/></colorScale></cfRule></conditionalFormatting>` +
    `<conditionalFormatting sqref="M${prim}:M${ult}"><cfRule type="cellIs" dxfId="0" priority="2" operator="greaterThan"><formula>7</formula></cfRule></conditionalFormatting>`;
  const g1: DefGrafico = {
    titulo: "Diesel S-10 por posto (acompanha o filtro da tabela)",
    deitado: true,
    minimo: piso(menorGeral),
    rotulos: true,
    series: [
      {
        nome: COLUNAS_TABELA[8],
        refNome: ref(ABA_TABELA, 8, t1.linha),
        refCategorias: ref(ABA_TABELA, 4, prim, ult),
        categorias: linhas.map((l) => l.posto),
        refValores: ref(ABA_TABELA, 8, prim, ult),
        valores: linhas.map((l) => l.s10),
        cor: VERDE,
      },
    ],
  };
  const ancora1: Ancora = { col1: COLUNAS_TABELA.length + 1, lin1: t1.linha, col2: COLUNAS_TABELA.length + 11, lin2: t1.linha + Math.max(linhas.length + 2, 18) };

  // ---- aba 2: resumo por estado e por BR
  const t2: DefTabela = { id: 2, nome: "PorEstado", colunas: COLUNAS_ESTADO, linha: 4, linhas: porEstado.length };
  const t3: DefTabela = { id: 3, nome: "PorBR", colunas: COLUNAS_BR, linha: t2.linha + Math.max(porEstado.length, 1) + 3, linhas: porBR.length };
  const moedas = [0, 0, E_MOEDA, E_MOEDA, E_MOEDA];
  const aba2 = [
    linha(1, [`Resumo por estado e por BR · preços de ${d}/${m}/${a}`], [E_TITULO], ' ht="24" customHeight="1"'),
    linha(2, ["Menor, média e maior preço do Diesel S-10 entre os postos da tabela. Os gráficos ficam à direita."], [E_NOTA]),
    linha(t2.linha, COLUNAS_ESTADO, COLUNAS_ESTADO.map(() => E_CABECALHO), ' ht="30" customHeight="1"'),
    ...porEstado.map((r, i) => linha(t2.linha + 1 + i, [r.estado, r.postos, r.menor, r.media, r.maior, r.maisBarato], moedas)),
    linha(t3.linha - 1, ["Por BR, dentro de cada estado"], [E_SUBTITULO]),
    linha(t3.linha, COLUNAS_BR, COLUNAS_BR.map(() => E_CABECALHO), ' ht="30" customHeight="1"'),
    ...porBR.map((r, i) => linha(t3.linha + 1 + i, [r.rotulo, r.postos, r.menor, r.media, r.maior, r.maisBarato, r.estado, r.br], moedas)),
  ];
  const serieResumo = (t: DefTabela, rs: ResumoGrupo[], colPrimeiroPreco: number): Serie[] =>
    (["menor", "media", "maior"] as const).map((campo, k) => ({
      nome: t.colunas[colPrimeiroPreco + k],
      refNome: ref(ABA_RESUMO, colPrimeiroPreco + k, t.linha),
      refCategorias: ref(ABA_RESUMO, 0, t.linha + 1, t.linha + Math.max(rs.length, 1)),
      categorias: rs.map((r) => r.rotulo),
      refValores: ref(ABA_RESUMO, colPrimeiroPreco + k, t.linha + 1, t.linha + Math.max(rs.length, 1)),
      valores: rs.map((r) => r[campo]),
      cor: [VERDE, AZUL, LARANJA][k],
    }));
  const g2: DefGrafico = { titulo: "Diesel S-10 por estado: menor, média e maior", deitado: false, minimo: piso(menorGeral), rotulos: true, series: serieResumo(t2, porEstado, 2) };
  const g3: DefGrafico = { titulo: "Diesel S-10 por BR: menor, média e maior", deitado: true, minimo: piso(menorGeral), rotulos: false, series: serieResumo(t3, porBR, 2) };
  const ancora2: Ancora = { col1: COLUNAS_BR.length + 1, lin1: 3, col2: COLUNAS_BR.length + 13, lin2: 21 };
  const ancora3: Ancora = { col1: COLUNAS_BR.length + 1, lin1: 22, col2: COLUNAS_BR.length + 13, lin2: 22 + Math.max(porBR.length * 2 + 4, 18) };

  // ---- aba 3: preço médio pago em cada posto (histórico de abastecimentos)
  const { medias, semHistorico, de, ate } = mediasPorPosto(tabela, abastecimentos);
  const t4: DefTabela = { id: 4, nome: "MediaPorPosto", colunas: COLUNAS_MEDIA, linha: 5, linhas: medias.length };
  const prim4 = t4.linha + 1;
  const ult4 = t4.linha + Math.max(medias.length, 1);
  const periodo = de && ate ? `de ${fmtData(de)} a ${fmtData(ate)}` : "do histórico";
  const aba3 = [
    linha(1, ["Preço médio pago por posto · Diesel S-10"], [E_TITULO], ' ht="24" customHeight="1"'),
    linha(2, [`Média dos abastecimentos de Diesel S-10 Comum da frota ${periodo} (a mesma conta do site). Preço atual = o da aba “${ABA_TABELA}”.`], [E_NOTA]),
    linha(3, ["Use as setas do cabeçalho para filtrar ou ordenar; o gráfico ao lado acompanha o filtro. Atual menos a média: verde = hoje está mais barato que a média; laranja = mais caro."], [E_NOTA]),
    ...(semHistorico.length ? [linha(4, [`Sem abastecimento de S-10 no período (fora desta aba): ${semHistorico.join(", ")}.`], [E_NOTA])] : []),
    linha(t4.linha, COLUNAS_MEDIA, COLUNAS_MEDIA.map(() => E_CABECALHO), ' ht="46" customHeight="1"'),
    ...medias.map((r, i) =>
      linha(
        prim4 + i,
        [r.estado, r.br, r.km, r.posto, r.cidade, r.media, r.menor, r.maior, r.abastecimentos, r.litros, { data: r.primeiro }, { data: r.ultimo }, r.atual, r.diferenca],
        [0, 0, 0, 0, 0, E_MOEDA, E_MOEDA, E_MOEDA, 0, E_INTEIRO, 0, 0, E_MOEDA, E_MOEDA],
      ),
    ),
  ];
  const formatacao3 =
    `<conditionalFormatting sqref="F${prim4}:F${ult4}"><cfRule type="colorScale" priority="1"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/>` +
    `<color rgb="FF63BE7B"/><color rgb="FFFFEB84"/><color rgb="FFF8696B"/></colorScale></cfRule></conditionalFormatting>` +
    `<conditionalFormatting sqref="N${prim4}:N${ult4}"><cfRule type="cellIs" dxfId="1" priority="2" operator="lessThan"><formula>0</formula></cfRule>` +
    `<cfRule type="cellIs" dxfId="0" priority="3" operator="greaterThan"><formula>0</formula></cfRule></conditionalFormatting>`;
  const g4: DefGrafico = {
    titulo: `Preço médio pago por posto, ${periodo} (acompanha o filtro)`,
    deitado: true,
    minimo: piso(medias.length ? Math.min(...medias.map((r) => r.media)) : menorGeral),
    rotulos: true,
    series: [
      {
        nome: COLUNAS_MEDIA[5],
        refNome: ref(ABA_MEDIA, 5, t4.linha),
        refCategorias: ref(ABA_MEDIA, 3, prim4, ult4),
        categorias: medias.map((r) => r.posto),
        refValores: ref(ABA_MEDIA, 5, prim4, ult4),
        valores: medias.map((r) => r.media),
        cor: AZUL,
      },
    ],
  };
  const ancora4: Ancora = { col1: COLUNAS_MEDIA.length + 1, lin1: t4.linha - 1, col2: COLUNAS_MEDIA.length + 11, lin2: t4.linha + Math.max(medias.length + 2, 18) };

  const TIPO = "application/vnd.openxmlformats-officedocument";
  const arquivos: Record<string, string> = {
    "[Content_Types].xml":
      CAB +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="${TIPO}.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${TIPO}.spreadsheetml.styles+xml"/>` +
      [1, 2, 3].map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TIPO}.spreadsheetml.worksheet+xml"/>`).join("") +
      [1, 2, 3, 4].map((n) => `<Override PartName="/xl/tables/table${n}.xml" ContentType="${TIPO}.spreadsheetml.table+xml"/>`).join("") +
      [1, 2, 3].map((n) => `<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="${TIPO}.drawing+xml"/>`).join("") +
      [1, 2, 3, 4].map((n) => `<Override PartName="/xl/charts/chart${n}.xml" ContentType="${TIPO}.drawingml.chart+xml"/>`).join("") +
      `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>` +
      `<Override PartName="/docProps/app.xml" ContentType="${TIPO}.extended-properties+xml"/></Types>`,
    "_rels/.rels": rels([
      [`${REL}/officeDocument`, "xl/workbook.xml"],
      ["http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"],
      [`${REL}/extended-properties`, "docProps/app.xml"],
    ]),
    "docProps/core.xml":
      CAB +
      `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>Diesel S-10 · Rede HG · ${d}/${m}/${a}</dc:title><dc:creator>Painel de Preços · Rede HG</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${agora.toISOString().replace(/\.\d+Z$/, "Z")}</dcterms:created></cp:coreProperties>`,
    "docProps/app.xml": CAB + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>`,
    "xl/workbook.xml":
      CAB +
      `<workbook xmlns="${NS}" xmlns:r="${NS_R}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>` +
      `<sheet name="${ABA_TABELA}" sheetId="1" r:id="rId1"/><sheet name="${ABA_RESUMO}" sheetId="2" r:id="rId2"/><sheet name="${ABA_MEDIA}" sheetId="3" r:id="rId3"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rels([
      [`${REL}/worksheet`, "worksheets/sheet1.xml"],
      [`${REL}/worksheet`, "worksheets/sheet2.xml"],
      [`${REL}/worksheet`, "worksheets/sheet3.xml"],
      [`${REL}/styles`, "styles.xml"],
    ]),
    "xl/styles.xml": ESTILOS,
    "xl/worksheets/sheet1.xml": xmlAba({ larguras: [16, 9, 8, 12, 26, 24, 30, 12, 13, 15, 11, 12, 7, 20], linhas: aba1, congelar: t1.linha, formatacao: formatacao1, tabelas: 1, selecionada: true }),
    "xl/worksheets/_rels/sheet1.xml.rels": rels([
      [`${REL}/drawing`, "../drawings/drawing1.xml"],
      [`${REL}/table`, "../tables/table1.xml"],
    ]),
    "xl/worksheets/sheet2.xml": xmlAba({ larguras: [18, 8, 12, 12, 12, 40, 16, 9], linhas: aba2, tabelas: 2 }),
    "xl/worksheets/_rels/sheet2.xml.rels": rels([
      [`${REL}/drawing`, "../drawings/drawing2.xml"],
      [`${REL}/table`, "../tables/table2.xml"],
      [`${REL}/table`, "../tables/table3.xml"],
    ]),
    "xl/worksheets/sheet3.xml": xmlAba({ larguras: [16, 9, 8, 26, 24, 13, 11, 11, 13, 10, 11, 11, 11, 13], linhas: aba3, congelar: t4.linha, formatacao: formatacao3, tabelas: 1 }),
    "xl/worksheets/_rels/sheet3.xml.rels": rels([
      [`${REL}/drawing`, "../drawings/drawing3.xml"],
      [`${REL}/table`, "../tables/table4.xml"],
    ]),
    "xl/tables/table1.xml": xmlTabela(t1, "TableStyleMedium7"),
    "xl/tables/table2.xml": xmlTabela(t2, "TableStyleMedium7"),
    "xl/tables/table3.xml": xmlTabela(t3, "TableStyleMedium7"),
    "xl/tables/table4.xml": xmlTabela(t4, "TableStyleMedium2"),
    "xl/drawings/drawing1.xml": xmlDesenho([ancora1]),
    "xl/drawings/_rels/drawing1.xml.rels": rels([[`${REL}/chart`, "../charts/chart1.xml"]]),
    "xl/drawings/drawing2.xml": xmlDesenho([ancora2, ancora3]),
    "xl/drawings/_rels/drawing2.xml.rels": rels([
      [`${REL}/chart`, "../charts/chart2.xml"],
      [`${REL}/chart`, "../charts/chart3.xml"],
    ]),
    "xl/charts/chart1.xml": xmlGrafico(g1),
    "xl/charts/chart2.xml": xmlGrafico(g2),
    "xl/charts/chart3.xml": xmlGrafico(g3),
    "xl/drawings/drawing3.xml": xmlDesenho([ancora4]),
    "xl/drawings/_rels/drawing3.xml.rels": rels([[`${REL}/chart`, "../charts/chart4.xml"]]),
    "xl/charts/chart4.xml": xmlGrafico(g4),
  };
  return zipSync(Object.fromEntries(Object.entries(arquivos).map(([nome, xml]) => [nome, strToU8(xml)])), { level: 6 });
}
