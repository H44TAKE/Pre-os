import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef } from "react";
import { Ban, X } from "lucide-react";
import { useDataset } from "../lib/data";
import { buildAgg } from "../lib/aggregate";
import { fmtBRL, fmtDateLong, fmtDateShort } from "../lib/format";
import { useFiltroHist } from "../hooks/useFiltroHist";
import { BandeiraTag, Delta } from "./ui";
import { LineChart } from "./LineChart";
import { RecordsList } from "./RecordsList";
function Stat({ rotulo, valor, tom }) {
    return (_jsxs("div", { className: `stat ${tom ? `stat-${tom}` : ""}`, children: [_jsx("div", { className: "stat-rotulo", children: rotulo }), _jsx("div", { className: "stat-valor num", children: valor })] }));
}
function Historico({ posto }) {
    const { servico, rows } = useFiltroHist();
    const agg = useMemo(() => (posto.histKey ? buildAgg(rows, servico).find((e) => e.key === posto.histKey) ?? null : null), [rows, servico, posto.histKey]);
    const rotulos = useMemo(() => agg?.records.map((r) => fmtDateShort(r.dataISO)) ?? [], [agg]);
    const series = useMemo(() => (agg ? [{ rotulo: posto.nome, dados: agg.records.map((r) => r.valor) }] : []), [agg, posto.nome]);
    if (!posto.histKey) {
        return _jsx("p", { className: "aviso", children: "Este posto n\u00E3o aparece no hist\u00F3rico de abastecimentos da frota." });
    }
    if (!agg) {
        return (_jsxs(_Fragment, { children: [_jsx("div", { className: "stats", children: _jsx(Stat, { rotulo: "Abastecimentos", valor: "0" }) }), _jsxs("p", { className: "aviso", children: ["Nenhum registro deste posto para ", servico.toLowerCase(), " no per\u00EDodo escolhido."] })] }));
    }
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "stats", children: [_jsx(Stat, { rotulo: "Abastecimentos", valor: String(agg.count) }), _jsx(Stat, { rotulo: "Menor pre\u00E7o", valor: fmtBRL(agg.min), tom: "min" }), _jsx(Stat, { rotulo: "Maior pre\u00E7o", valor: fmtBRL(agg.max), tom: "max" }), _jsx(Stat, { rotulo: "Pre\u00E7o m\u00E9dio", valor: fmtBRL(agg.avg) }), _jsx(Stat, { rotulo: "Total gasto", valor: fmtBRL(agg.totalGasto) })] }), _jsx(LineChart, { rotulos: rotulos, series: series, altura: 210, legenda: false }), _jsx(RecordsList, { records: agg.records })] }));
}
/** Painel lateral com os detalhes de um posto (preço atual + histórico). Abre com ?posto=<id>. */
export function PostoDrawer({ posto, onClose }) {
    const ref = useRef(null);
    const { atual, anterior } = useDataset();
    const { servico } = useFiltroHist();
    useEffect(() => {
        const d = ref.current;
        if (!d)
            return;
        if (posto && !d.open)
            d.showModal();
        if (!posto && d.open)
            d.close();
    }, [posto]);
    return (_jsx("dialog", { ref: ref, className: "drawer", "aria-labelledby": "drawer-titulo", onClose: onClose, onClick: (e) => {
            if (e.target === ref.current)
                onClose();
        }, children: posto && (_jsxs("div", { className: "drawer-corpo", children: [_jsxs("header", { className: "drawer-head", children: [_jsxs("div", { children: [_jsx("h2", { id: "drawer-titulo", children: posto.nome }), _jsx("p", { className: "muted", children: posto.foraDaTabela ? "Fora da tabela de preços" : [posto.cidade, posto.regiaoNome].filter(Boolean).join(" · ") })] }), _jsx("button", { type: "button", className: "btn-icone", onClick: onClose, "aria-label": "Fechar", children: _jsx(X, { size: 18, "aria-hidden": "true" }) })] }), posto.naoAbastece && (_jsxs("p", { className: "aviso-posto", children: [_jsx(Ban, { size: 16, "aria-hidden": "true" }), " A rede n\u00E3o abastece mais neste posto."] })), posto.foraDaTabela ? (_jsxs(_Fragment, { children: [posto.s10 !== null && posto.s10Data && (_jsxs("section", { className: "drawer-precos", "aria-label": "Pre\u00E7o S-10", children: [_jsx("div", { className: "drawer-precos-linha", children: _jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "S-10" }), _jsx("div", { className: "preco-grande preco-s10 num", children: fmtBRL(posto.s10) })] }) }), _jsxs("p", { className: "muted fonte-linha", children: ["Mapa Ticketlog, pre\u00E7o de ", fmtDateLong(posto.s10Data)] })] })), _jsxs("p", { className: "aviso", children: ["Este posto aparece no hist\u00F3rico de abastecimentos, mas n\u00E3o est\u00E1 na tabela de pre\u00E7os atual.", posto.s10 === null ? " Sem preço de referência." : ""] })] })) : (_jsxs("section", { className: "drawer-precos", "aria-label": "Pre\u00E7o atual", children: [_jsxs("div", { className: "drawer-precos-linha", children: [_jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "S-500" }), _jsx("div", { className: "preco-grande num", children: posto.s500 === null ? "—" : fmtBRL(posto.s500) })] }), _jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "S-10" }), _jsx("div", { className: "preco-grande preco-s10 num", children: posto.s10 === null ? "—" : fmtBRL(posto.s10) })] }), anterior && (_jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "Varia\u00E7\u00E3o S-10" }), _jsx("div", { className: "preco-grande preco-delta", children: _jsx(Delta, { valor: posto.deltaS10 }) })] }))] }), atual.ticketlogEm && posto.s10 !== null && (_jsxs("p", { className: "muted fonte-linha", children: ["S-10: ", posto.s10Fonte === "ticketlog" && posto.s10Data ? `Mapa Ticketlog, preço de ${fmtDateLong(posto.s10Data)}` : "preço anterior da tabela (o mapa não tem este posto)"] })), _jsxs("dl", { className: "drawer-meta", children: [_jsxs("div", { children: [_jsx("dt", { children: "Rodovia" }), _jsx("dd", { children: posto.rodovia })] }), _jsxs("div", { children: [_jsx("dt", { children: "Bandeira" }), _jsx("dd", { children: _jsx(BandeiraTag, { bandeira: posto.bandeira }) })] }), _jsxs("div", { children: [_jsx("dt", { children: "Atualizado em" }), _jsx("dd", { children: fmtDateLong(posto.s10Fonte === "ticketlog" && posto.s10Data ? posto.s10Data : atual.atualizadoEm) })] })] })] })), _jsxs("section", { "aria-label": "Hist\u00F3rico de abastecimentos", children: [_jsxs("h3", { className: "drawer-secao", children: ["Hist\u00F3rico de abastecimentos ", _jsxs("span", { className: "muted", children: ["\u00B7 ", servico] })] }), _jsx(Historico, { posto: posto })] })] })) }));
}
