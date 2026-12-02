import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Fragment, useMemo } from "react";
import { Search } from "lucide-react";
import { useDataset } from "../lib/data";
import { fmtBRL, fmtNum, plural } from "../lib/format";
import { norm } from "../lib/match";
import { useParams2 } from "../hooks/useParam";
import { AvisoNaoAbastece, BandeiraTag, Chips, Delta, FonteTabela, PageHead, Vazio } from "../components/ui";
const ORDENS = [
    { valor: "regiao", rotulo: "Por região" },
    { valor: "menor", rotulo: "Menor S-10" },
    { valor: "maior", rotulo: "Maior S-10" },
    { valor: "nome", rotulo: "Nome (A–Z)" },
];
function Resumo() {
    const { kpis, atual } = useDataset();
    const { get, set } = useParams2();
    const abrir = (p) => set({ posto: p.id }, { push: true });
    return (_jsxs("section", { className: "resumo", "aria-label": "Resumo da rede", children: [_jsxs("div", { className: "resumo-col", children: [_jsx("h2", { className: "resumo-tit", children: "Faixa de S-10 na rede" }), _jsxs("div", { className: "faixa", children: [kpis.menor && (_jsxs("button", { type: "button", className: "faixa-item faixa-min", onClick: () => abrir(kpis.menor), children: [_jsx("span", { className: "faixa-rotulo", children: "Menor" }), _jsx("span", { className: "faixa-valor num", children: fmtBRL(kpis.menor.s10) }), _jsxs("span", { className: "faixa-posto", children: [kpis.menor.nome, " \u00B7 ", kpis.menor.regiaoNome] })] })), kpis.maior && (_jsxs("button", { type: "button", className: "faixa-item faixa-max", onClick: () => abrir(kpis.maior), children: [_jsx("span", { className: "faixa-rotulo", children: "Maior" }), _jsx("span", { className: "faixa-valor num", children: fmtBRL(kpis.maior.s10) }), _jsxs("span", { className: "faixa-posto", children: [kpis.maior.nome, " \u00B7 ", kpis.maior.regiaoNome] })] }))] }), _jsxs("p", { className: "muted resumo-nota", children: [plural(kpis.total, "posto", "postos"), " em ", atual.regioes.length, " regi\u00F5es", kpis.semPreco > 0 && ` · ${plural(kpis.semPreco, "sem S-10", "sem S-10")}`] })] }), _jsxs("div", { className: "resumo-col", children: [_jsx("h2", { className: "resumo-tit", children: "M\u00E9dia de S-10 por regi\u00E3o" }), _jsx("ul", { className: "media-lista", children: kpis.mediaPorRegiao.map((r) => (_jsx("li", { children: _jsxs("button", { type: "button", className: "media-linha", "aria-pressed": get("regiao") === r.sigla, onClick: () => set({ regiao: get("regiao") === r.sigla ? null : r.sigla }), title: `Filtrar por ${r.nome}`, children: [_jsx("span", { className: "media-sigla", children: r.sigla }), _jsx("span", { className: "media-nome", children: r.nome }), _jsx("span", { className: "media-valor num", children: fmtNum(r.media) })] }) }, r.sigla))) })] }), _jsxs("div", { className: "resumo-col", children: [_jsx("h2", { className: "resumo-tit", children: "5 mais baratos \u00B7 S-10" }), _jsx("ol", { className: "top5", children: kpis.top5.map((p) => (_jsx("li", { children: _jsxs("button", { type: "button", className: "top5-linha", onClick: () => abrir(p), children: [_jsx("span", { className: "top5-nome", children: p.nome }), _jsx("span", { className: "top5-reg", children: p.regiaoSigla }), _jsx("span", { className: "top5-valor num", children: fmtNum(p.s10) })] }) }, p.id))) })] })] }));
}
function Linha({ p, mostrarRegiao, melhor, comVariacao, marcarFonte }) {
    const { set } = useParams2();
    const abrir = () => set({ posto: p.id }, { push: true });
    return (_jsxs("tr", { className: `linha-posto${p.naoAbastece ? " nao-abastece" : ""}`, onClick: abrir, children: [_jsxs("th", { scope: "row", className: "col-posto", children: [_jsx("button", { type: "button", className: "link-posto", onClick: (e) => { e.stopPropagation(); abrir(); }, "aria-label": `Ver detalhes de ${p.nome}`, children: p.nome }), p.naoAbastece && _jsx(AvisoNaoAbastece, {}), _jsxs("span", { className: "sub", children: [p.cidade, mostrarRegiao && ` · ${p.regiaoSigla}`] })] }), _jsx("td", { className: "col-rodovia", children: p.rodovia }), _jsx("td", { className: "col-bandeira", children: _jsx(BandeiraTag, { bandeira: p.bandeira }) }), _jsx("td", { className: "col-preco num", children: p.s500 === null ? _jsx("span", { className: "muted", children: "\u2014" }) : fmtNum(p.s500) }), _jsxs("td", { className: "col-preco col-s10 num", children: [p.s10 === null ? _jsx("span", { className: "muted", children: "\u2014" }) : fmtNum(p.s10), marcarFonte && p.s10 !== null && p.s10Fonte !== "ticketlog" && _jsx(FonteTabela, {}), melhor && !p.naoAbastece && _jsx("span", { className: "selo-barato", children: "mais barato" })] }), comVariacao && (_jsx("td", { className: "col-delta", children: _jsx(Delta, { valor: p.deltaS10 }) }))] }));
}
export function PrecosPage() {
    const { postos, atual, anterior } = useDataset();
    const marcarFonte = Boolean(atual.ticketlogEm);
    const { get, set } = useParams2();
    const regiao = get("regiao") ?? "TODAS";
    const bandeira = get("bandeira") ?? "TODAS";
    const ordem = (ORDENS.some((o) => o.valor === get("ordem")) ? get("ordem") : "regiao");
    const q = get("q") ?? "";
    const bandeiras = useMemo(() => [...new Set(postos.filter((p) => p.bandeira).map((p) => p.bandeira))].sort(), [postos]);
    const menorPorRegiao = useMemo(() => {
        const m = new Map();
        for (const r of atual.regioes) {
            if (r.postos.length < 2)
                continue;
            const v = r.postos.filter((p) => p.s10 !== null).map((p) => p.s10);
            if (v.length)
                m.set(r.sigla, Math.min(...v));
        }
        return m;
    }, [atual]);
    const filtrados = useMemo(() => {
        const nq = norm(q);
        return postos.filter((p) => {
            if (p.foraDaTabela)
                return false;
            if (regiao !== "TODAS" && p.regiaoSigla !== regiao)
                return false;
            if (bandeira !== "TODAS" && p.bandeira !== bandeira)
                return false;
            if (!nq)
                return true;
            return [p.nome, p.cidade, p.bandeira, p.rodovia].some((c) => norm(c).includes(nq));
        });
    }, [postos, regiao, bandeira, q]);
    const ordenados = useMemo(() => {
        if (ordem === "regiao")
            return filtrados;
        const nulo = ordem === "menor" ? Infinity : -Infinity;
        return [...filtrados].sort((a, b) => {
            if (ordem === "nome")
                return a.nome.localeCompare(b.nome, "pt-BR");
            const va = a.s10 ?? nulo;
            const vb = b.s10 ?? nulo;
            return ordem === "menor" ? va - vb : vb - va;
        });
    }, [filtrados, ordem]);
    const comVariacao = anterior !== null;
    const agrupar = ordem === "regiao";
    return (_jsxs(_Fragment, { children: [_jsx(PageHead, { titulo: "Pre\u00E7os atuais", children: "Diesel por posto da rede credenciada. Clique em um posto para ver o hist\u00F3rico de abastecimentos." }), _jsx(Resumo, {}), _jsxs("div", { className: "toolbar", children: [_jsxs("label", { className: "busca", children: [_jsx(Search, { size: 16, "aria-hidden": "true" }), _jsx("span", { className: "visually-hidden", children: "Buscar posto, cidade, rodovia ou bandeira" }), _jsx("input", { type: "search", value: q, onChange: (e) => set({ q: e.target.value }), placeholder: "Buscar posto, cidade, rodovia ou bandeira\u2026", autoComplete: "off" })] }), _jsx(Chips, { rotulo: "Regi\u00E3o", valor: regiao, onChange: (v) => set({ regiao: v === "TODAS" ? null : v }), opcoes: [{ valor: "TODAS", rotulo: "Todas" }, ...atual.regioes.map((r) => ({ valor: r.sigla, rotulo: r.sigla, titulo: r.nome }))] }), _jsxs("label", { className: "campo", children: [_jsx("span", { children: "Bandeira" }), _jsxs("select", { value: bandeira, onChange: (e) => set({ bandeira: e.target.value === "TODAS" ? null : e.target.value }), children: [_jsx("option", { value: "TODAS", children: "Todas" }), bandeiras.map((b) => (_jsx("option", { value: b, children: b }, b)))] })] }), _jsxs("label", { className: "campo", children: [_jsx("span", { children: "Ordenar" }), _jsx("select", { value: ordem, onChange: (e) => set({ ordem: e.target.value === "regiao" ? null : e.target.value }), children: ORDENS.map((o) => (_jsx("option", { value: o.valor, children: o.rotulo }, o.valor))) })] })] }), ordenados.length === 0 ? (_jsx(Vazio, { children: "Nenhum posto encontrado com esses filtros." })) : (_jsx("div", { className: "tabela-wrap", children: _jsxs("table", { className: "tabela tabela-precos", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { scope: "col", children: "Posto" }), _jsx("th", { scope: "col", className: "col-rodovia", children: "Rodovia" }), _jsx("th", { scope: "col", children: "Bandeira" }), _jsx("th", { scope: "col", className: "col-preco", children: "S-500" }), _jsx("th", { scope: "col", className: "col-preco", children: "S-10" }), comVariacao && _jsx("th", { scope: "col", className: "col-delta", title: "Varia\u00E7\u00E3o do S-10 desde a atualiza\u00E7\u00E3o anterior", children: "Var. S-10" })] }) }), _jsx("tbody", { children: agrupar
                                ? atual.regioes.map((r) => {
                                    const doGrupo = ordenados.filter((p) => p.regiaoSigla === r.sigla);
                                    if (!doGrupo.length)
                                        return null;
                                    return (_jsxs(Fragment, { children: [_jsx("tr", { className: "grupo", children: _jsxs("th", { colSpan: comVariacao ? 6 : 5, scope: "colgroup", children: [r.nome, " ", _jsxs("span", { className: "muted", children: ["\u00B7 ", plural(doGrupo.length, "posto", "postos")] })] }) }), doGrupo.map((p) => (_jsx(Linha, { p: p, mostrarRegiao: false, melhor: p.s10 !== null && menorPorRegiao.get(r.sigla) === p.s10, comVariacao: comVariacao, marcarFonte: marcarFonte }, p.id)))] }, r.sigla));
                                })
                                : ordenados.map((p) => _jsx(Linha, { p: p, mostrarRegiao: true, melhor: p.s10 !== null && menorPorRegiao.get(p.regiaoSigla) === p.s10, comVariacao: comVariacao, marcarFonte: marcarFonte }, p.id)) })] }) }))] }));
}
