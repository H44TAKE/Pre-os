import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Search, TrendingUp } from "lucide-react";
import { useDataset } from "../lib/data";
import { buildAgg, datasAtivas, resumoEstabelecimentos } from "../lib/aggregate";
import { estatPosto, kpisHistorico, serieRede } from "../lib/historico";
import { fmtBRL, fmtDateLong, fmtDateShort, fmtLitros, fmtNum, plural } from "../lib/format";
import { norm } from "../lib/match";
import { useVisibilidade } from "../lib/storage";
import { useFiltroHist } from "../hooks/useFiltroHist";
import { useParams2 } from "../hooks/useParam";
import { AvisoNaoAbastece, Chips, Delta, PageHead, Switch, Vazio } from "../components/ui";
import { LineChart } from "../components/LineChart";
import { Sparkline } from "../components/Sparkline";
const MAX_DESTAQUES = 6;
function addDias(iso, dias) {
    const d = new Date(iso + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
}
function ordenar(lista, { col, dir }) {
    return [...lista].sort((a, b) => {
        if (col === "nome")
            return dir * a.nome.localeCompare(b.nome, "pt-BR");
        const va = a[col];
        const vb = b[col];
        if (va === null && vb === null)
            return 0;
        if (va === null)
            return 1; // sem valor vai sempre para o fim
        if (vb === null)
            return -1;
        return dir * (va - vb) || a.nome.localeCompare(b.nome, "pt-BR");
    });
}
const CABECALHOS = [
    { col: "nome", rotulo: "Posto", num: false },
    { col: "count", rotulo: "Abast.", num: true, opc: true },
    { col: "quantidade", rotulo: "Quantidade", num: true, opc: true },
    { col: "gasto", rotulo: "Gasto total", num: true, opc: true },
    { col: "medio", rotulo: "Preço médio", num: true },
    { col: "min", rotulo: "Menor", num: true, opc: true },
    { col: "max", rotulo: "Maior", num: true, opc: true },
    { col: "ultimo", rotulo: "Último", num: true, opc: true },
    { col: "variacao", rotulo: "Variação", num: true },
];
function Kpi({ rotulo, valor, sub }) {
    return (_jsxs("div", { className: "kpi", children: [_jsx("span", { className: "kpi-rotulo", children: rotulo }), _jsx("strong", { className: "kpi-valor num", children: valor }), sub && _jsx("span", { className: "kpi-sub", children: sub })] }));
}
export function HistoricoPage() {
    const { abastecimentos, postos } = useDataset();
    const { servico, de, ate, minData, maxData, rows, setServico, setPeriodo } = useFiltroHist();
    const { set } = useParams2();
    const vis = useVisibilidade();
    const [busca, setBusca] = useState("");
    const [ordem, setOrdem] = useState({ col: "count", dir: -1 });
    const [destaques, setDestaques] = useState([]);
    const [tabelaAberta, setTabelaAberta] = useState(false);
    const abrirPosto = (histKey) => {
        const p = postos.find((x) => x.histKey === histKey);
        if (p)
            set({ posto: p.id }, { push: true });
    };
    const bloqueados = useMemo(() => new Set(postos.filter((p) => p.naoAbastece && p.histKey).map((p) => p.histKey)), [postos]);
    const agg = useMemo(() => buildAgg(rows, servico), [rows, servico]);
    const todosPostos = useMemo(() => resumoEstabelecimentos(abastecimentos.rows), [abastecimentos]);
    const visiveis = useMemo(() => agg.filter((e) => !vis.ocultos.has(e.key)), [agg, vis.ocultos]);
    const datas = useMemo(() => datasAtivas(visiveis), [visiveis]);
    const kpis = useMemo(() => kpisHistorico(visiveis), [visiveis]);
    const rede = useMemo(() => serieRede(visiveis, datas), [visiveis, datas]);
    const stats = useMemo(() => agg.map(estatPosto), [agg]);
    const q = norm(busca);
    const linhas = useMemo(() => ordenar(stats.filter((s) => !q || norm(s.nome).includes(q)), ordem), [stats, q, ordem]);
    const destaquesAtivos = destaques.filter((k) => visiveis.some((v) => v.key === k));
    const rotulos = useMemo(() => datas.map(fmtDateShort), [datas]);
    const series = useMemo(() => [
        { rotulo: "Média da rede", dados: rede.media, tipo: "media" },
        { rotulo: "Mais barato do dia", dados: rede.min, tipo: "min" },
        { rotulo: "Mais caro do dia", dados: rede.max, tipo: "max" },
        ...destaquesAtivos.flatMap((k) => {
            const e = visiveis.find((v) => v.key === k);
            return e ? [{ rotulo: e.nome, dados: datas.map((d) => (d in e.byDate ? e.byDate[d] : null)), tipo: "posto" }] : [];
        }),
    ], [rede, destaquesAtivos, visiveis, datas]);
    const temPreco = kpis.medio !== null;
    const periodoAtivo = !de && !ate ? "tudo" : ate === null && de === addDias(maxData, -6) ? "7" : ate === null && de === addDias(maxData, -13) ? "14" : "custom";
    const alternarDestaque = (key) => setDestaques((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : prev.length < MAX_DESTAQUES ? [...prev, key] : prev));
    const ordenarPor = (col) => setOrdem((o) => (o.col === col ? { col, dir: (o.dir * -1) } : { col, dir: col === "nome" ? 1 : -1 }));
    const linhasTabela = visiveis.filter((e) => !q || norm(e.nome).includes(q));
    return (_jsxs(_Fragment, { children: [_jsxs(PageHead, { titulo: "Hist\u00F3rico de abastecimentos", children: [fmtDateLong(minData), " a ", fmtDateLong(maxData), " \u00B7 ", plural(todosPostos.length, "posto", "postos"), " na base"] }), _jsxs("section", { className: "filtros", "aria-label": "Filtros", children: [_jsxs("div", { className: "campo-grupo", children: [_jsx("span", { className: "campo-rotulo", children: "Produto" }), _jsx(Chips, { rotulo: "Produto", valor: servico, onChange: setServico, opcoes: abastecimentos.servicos.map((s) => ({ valor: s, rotulo: s })) })] }), _jsxs("div", { className: "campo-grupo", children: [_jsx("span", { className: "campo-rotulo", children: "Per\u00EDodo" }), _jsx(Chips, { rotulo: "Per\u00EDodo", valor: periodoAtivo, onChange: (v) => {
                                    if (v === "tudo")
                                        setPeriodo(null, null);
                                    if (v === "7")
                                        setPeriodo(addDias(maxData, -6), null);
                                    if (v === "14")
                                        setPeriodo(addDias(maxData, -13), null);
                                }, opcoes: [
                                    { valor: "tudo", rotulo: "Tudo" },
                                    { valor: "14", rotulo: "Últimos 14 dias" },
                                    { valor: "7", rotulo: "Últimos 7 dias" },
                                    ...(periodoAtivo === "custom" ? [{ valor: "custom", rotulo: "Personalizado" }] : []),
                                ] }), _jsxs("label", { className: "campo campo-data", children: [_jsx("span", { children: "De" }), _jsx("input", { type: "date", value: de ?? "", min: minData, max: ate ?? maxData, onChange: (e) => setPeriodo(e.target.value || null, ate) })] }), _jsxs("label", { className: "campo campo-data", children: [_jsx("span", { children: "At\u00E9" }), _jsx("input", { type: "date", value: ate ?? "", min: de ?? minData, max: maxData, onChange: (e) => setPeriodo(de, e.target.value || null) })] })] })] }), _jsxs("section", { className: "kpis", "aria-label": "Resumo do per\u00EDodo", children: [_jsx(Kpi, { rotulo: "Abastecimentos", valor: String(kpis.registros), sub: plural(kpis.postos, "posto", "postos") }), _jsx(Kpi, { rotulo: "Quantidade", valor: kpis.quantidade > 0 ? fmtLitros(kpis.quantidade) : "—" }), _jsx(Kpi, { rotulo: "Gasto total", valor: fmtBRL(kpis.gasto) }), _jsx(Kpi, { rotulo: "Pre\u00E7o m\u00E9dio", valor: temPreco ? fmtBRL(kpis.medio) : "—", sub: temPreco ? "ponderado pela quantidade" : "produto sem preço unitário" })] }), _jsxs("section", { className: "bloco", "aria-label": "Evolu\u00E7\u00E3o do pre\u00E7o", children: [_jsxs("div", { className: "bloco-topo", children: [_jsxs("div", { children: [_jsxs("h2", { children: ["Evolu\u00E7\u00E3o do pre\u00E7o \u00B7 ", servico] }), _jsx("p", { className: "muted", children: destaquesAtivos.length
                                            ? `Média da rede com ${plural(destaquesAtivos.length, "posto destacado", "postos destacados")}.`
                                            : "Média da rede e faixa do dia. Use o botão de gráfico na tabela abaixo para destacar postos (até 6)." })] }), destaquesAtivos.length > 0 && (_jsx("button", { type: "button", className: "link", onClick: () => setDestaques([]), children: "Limpar destaques" }))] }), temPreco && datas.length > 0 ? _jsx(LineChart, { rotulos: rotulos, series: series, altura: 340 }) : _jsx(Vazio, { children: visiveis.length === 0 ? "Nenhum posto visível. Ative ao menos um posto na tabela abaixo." : "Este produto não tem preço unitário para mostrar no gráfico." })] }), _jsxs("section", { className: "bloco", "aria-label": "Postos", children: [_jsxs("div", { className: "bloco-topo", children: [_jsxs("div", { children: [_jsx("h2", { children: "Postos" }), _jsx("p", { className: "muted", children: "Clique no nome para ver os detalhes. A chave liga ou desliga o posto no gr\u00E1fico, nos totais e na tabela di\u00E1ria; a escolha fica salva neste navegador." })] }), _jsxs("label", { className: "busca busca-pequena", children: [_jsx(Search, { size: 16, "aria-hidden": "true" }), _jsx("span", { className: "visually-hidden", children: "Filtrar postos" }), _jsx("input", { type: "search", value: busca, onChange: (e) => setBusca(e.target.value), placeholder: "Filtrar postos\u2026", autoComplete: "off" })] })] }), linhas.length === 0 ? (_jsx(Vazio, { children: stats.length === 0 ? "Nenhum abastecimento deste produto no período." : "Nenhum posto encontrado para essa busca." })) : (_jsx("div", { className: "tabela-wrap tabela-rolagem tabela-rank-wrap", children: _jsxs("table", { className: "tabela tabela-rank", children: [_jsx("thead", { children: _jsxs("tr", { children: [CABECALHOS.map((c) => (_jsx("th", { scope: "col", className: `${c.num ? "col-num" : ""} ${c.opc ? "col-opc" : ""}`, "aria-sort": ordem.col === c.col ? (ordem.dir === 1 ? "ascending" : "descending") : "none", children: _jsxs("button", { type: "button", className: "th-ordem", onClick: () => ordenarPor(c.col), children: [c.rotulo, ordem.col === c.col && (ordem.dir === 1 ? _jsx(ArrowUp, { size: 12, "aria-hidden": "true" }) : _jsx(ArrowDown, { size: 12, "aria-hidden": "true" }))] }) }, c.col))), _jsx("th", { scope: "col", className: "col-opc", children: "Tend\u00EAncia" }), _jsx("th", { scope: "col", className: "col-acoes", children: _jsx("span", { className: "visually-hidden", children: "A\u00E7\u00F5es" }) })] }) }), _jsx("tbody", { children: linhas.map((s) => {
                                        const on = vis.visivel(s.key);
                                        const destacado = destaques.includes(s.key);
                                        const cheio = !destacado && destaques.length >= MAX_DESTAQUES;
                                        return (_jsxs("tr", { className: on ? "" : "linha-off", children: [_jsxs("th", { scope: "row", children: [_jsx("button", { type: "button", className: "link-posto", onClick: () => abrirPosto(s.key), title: `Ver detalhes de ${s.nome}`, children: s.nome }), bloqueados.has(s.key) && _jsx(AvisoNaoAbastece, {}), _jsxs("span", { className: "sub", children: ["\u00FAltimo em ", fmtDateShort(s.ultimaData)] })] }), _jsx("td", { className: "col-num col-opc num", children: s.count }), _jsx("td", { className: "col-num col-opc num", children: s.quantidade > 0 ? fmtLitros(s.quantidade) : "—" }), _jsx("td", { className: "col-num col-opc num", children: fmtBRL(s.gasto) }), _jsx("td", { className: "col-num num c-medio", children: s.medio !== null ? fmtNum(s.medio) : "—" }), _jsx("td", { className: "col-num col-opc num min", children: s.min !== null ? fmtNum(s.min) : "—" }), _jsx("td", { className: "col-num col-opc num max", children: s.max !== null ? fmtNum(s.max) : "—" }), _jsx("td", { className: "col-num col-opc num", children: s.ultimo !== null ? fmtNum(s.ultimo) : "—" }), _jsx("td", { className: "col-num c-var", children: s.variacao !== null ? _jsx(Delta, { valor: Math.round(s.variacao * 100) / 100, contra: "no per\u00EDodo" }) : _jsx("span", { className: "muted", children: "\u2014" }) }), _jsx("td", { className: "col-opc spark-cel", children: s.ultimo !== null ? _jsx(Sparkline, { valores: s.serie }) : _jsx("span", { className: "muted", children: "\u2014" }) }), _jsxs("td", { className: "col-acoes", children: [_jsx("button", { type: "button", className: "btn-icone btn-mini", "aria-pressed": destacado, disabled: cheio || !on, title: destacado ? "Tirar do gráfico" : cheio ? `Máximo de ${MAX_DESTAQUES} destaques` : "Destacar no gráfico", "aria-label": `${destacado ? "Tirar" : "Destacar"} ${s.nome} no gráfico`, onClick: () => alternarDestaque(s.key), children: _jsx(TrendingUp, { size: 15, "aria-hidden": "true" }) }), _jsx(Switch, { ligado: on, onChange: () => vis.alternar(s.key), rotulo: `${on ? "Ocultar" : "Mostrar"} ${s.nome}` })] })] }, s.key));
                                    }) })] }) })), _jsxs("div", { className: "rank-rodape", children: [_jsxs("div", { className: "acoes", children: [_jsx("button", { type: "button", className: "link", onClick: vis.mostrarTodos, children: "Mostrar todos" }), _jsx("button", { type: "button", className: "link", onClick: () => vis.ocultarTodos(todosPostos.map((e) => e.key)), children: "Ocultar todos" })] }), _jsxs("span", { className: "muted", children: [visiveis.length, " de ", stats.length, " postos vis\u00EDveis neste produto"] })] })] }), _jsxs("section", { className: "bloco", "aria-label": "Tabela di\u00E1ria", children: [_jsxs("div", { className: "bloco-topo", children: [_jsxs("div", { children: [_jsx("h2", { children: "Pre\u00E7o por dia" }), _jsx("p", { className: "muted", children: "Pre\u00E7o unit\u00E1rio registrado em cada dia, para os postos vis\u00EDveis." })] }), _jsxs("button", { type: "button", className: "btn", "aria-expanded": tabelaAberta, onClick: () => setTabelaAberta((v) => !v), children: [tabelaAberta ? "Ocultar tabela" : "Ver tabela diária", _jsx(ChevronDown, { size: 16, "aria-hidden": "true", className: tabelaAberta ? "girar" : "" })] })] }), tabelaAberta &&
                        (linhasTabela.length === 0 ? (_jsx(Vazio, { children: "Nenhum posto vis\u00EDvel para esta busca ou produto." })) : (_jsxs(_Fragment, { children: [_jsx("div", { className: "tabela-wrap tabela-rolagem", children: _jsxs("table", { className: "tabela tabela-cruzada", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { scope: "col", children: "Estabelecimento" }), datas.map((d) => (_jsx("th", { scope: "col", className: "num", children: fmtDateShort(d) }, d)))] }) }), _jsx("tbody", { children: linhasTabela.map((e) => (_jsxs("tr", { children: [_jsx("th", { scope: "row", children: _jsx("button", { type: "button", className: "link-posto", onClick: () => abrirPosto(e.key), title: `Ver detalhes de ${e.nome}`, children: e.nome }) }), datas.map((d) => {
                                                            if (!(d in e.byDate))
                                                                return _jsx("td", { className: "vazia", children: "\u2014" }, d);
                                                            const v = e.byDate[d];
                                                            const cls = e.count > 1 && v === e.tableMin ? "min" : e.count > 1 && v === e.tableMax ? "max" : "";
                                                            return (_jsx("td", { className: `num ${cls}`, children: fmtBRL(v) }, d));
                                                        })] }, e.key))) })] }) }), _jsxs("div", { className: "legenda", children: [_jsxs("span", { children: [_jsx("i", { className: "sw sw-min" }), " Menor pre\u00E7o do posto no per\u00EDodo"] }), _jsxs("span", { children: [_jsx("i", { className: "sw sw-max" }), " Maior pre\u00E7o do posto no per\u00EDodo"] }), _jsx("span", { children: "\u2014 Sem abastecimento registrado no dia" })] })] })))] })] }));
}
