import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo } from "react";
import { ArrowLeftRight } from "lucide-react";
import { useDataset } from "../lib/data";
import { buildAgg } from "../lib/aggregate";
import { fmtBRL, fmtDateLong, fmtNum } from "../lib/format";
import { useParams2 } from "../hooks/useParam";
import { AvisoNaoAbastece, BandeiraTag, PageHead } from "../components/ui";
import { RecordsList } from "../components/RecordsList";
function Seletor({ id, rotulo, valor, onChange }) {
    const { postos } = useDataset();
    const grupos = useMemo(() => {
        const m = new Map();
        for (const p of postos) {
            const g = p.regiaoNome ?? "Fora da tabela de preços";
            m.set(g, [...(m.get(g) ?? []), p]);
        }
        for (const [k, v] of m)
            m.set(k, [...v].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
        return [...m.entries()];
    }, [postos]);
    return (_jsxs("div", { className: "seletor", children: [_jsx("label", { htmlFor: id, children: rotulo }), _jsxs("select", { id: id, value: valor, onChange: (e) => onChange(e.target.value), children: [_jsx("option", { value: "", children: "Selecione um posto\u2026" }), grupos.map(([nome, lista]) => (_jsx("optgroup", { label: nome, children: lista.map((p) => (_jsx("option", { value: p.id, children: p.nome }, p.id))) }, nome)))] })] }));
}
function Lado({ lado, posto, agg }) {
    return (_jsxs("article", { className: `cmp-card cmp-${lado}`, "aria-label": `Posto ${lado}: ${posto.nome}`, children: [_jsxs("header", { children: [_jsxs("span", { className: "cmp-lado", children: ["Posto ", lado] }), _jsx("h2", { children: posto.nome }), posto.naoAbastece && _jsx(AvisoNaoAbastece, {}), _jsx("p", { className: "muted", children: posto.foraDaTabela ? "Fora da tabela de preços" : `${posto.cidade} · ${posto.regiaoNome}` })] }), posto.foraDaTabela ? (posto.s10 !== null && posto.s10Data ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "cmp-precos", children: _jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "S-10" }), _jsx("div", { className: "preco-grande preco-s10 num", children: fmtBRL(posto.s10) })] }) }), _jsxs("p", { className: "muted fonte-linha", children: ["Mapa Ticketlog, pre\u00E7o de ", fmtDateLong(posto.s10Data)] })] })) : (_jsx("p", { className: "aviso", children: "Sem pre\u00E7o de refer\u00EAncia atual para este posto." }))) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "cmp-precos", children: [_jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "S-500" }), _jsx("div", { className: "preco-grande num", children: posto.s500 === null ? "—" : fmtBRL(posto.s500) })] }), _jsxs("div", { children: [_jsx("div", { className: "stat-rotulo", children: "S-10" }), _jsx("div", { className: "preco-grande preco-s10 num", children: posto.s10 === null ? "—" : fmtBRL(posto.s10) })] })] }), _jsxs("div", { className: "cmp-meta", children: [_jsx(BandeiraTag, { bandeira: posto.bandeira }), _jsx("span", { className: "muted", children: posto.rodovia })] })] })), _jsx("div", { className: "cmp-hist", children: agg ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "cmp-linha", children: [_jsx("span", { children: "Abastecimentos registrados" }), _jsx("strong", { className: "num", children: agg.count })] }), _jsxs("div", { className: "cmp-linha", children: [_jsx("span", { children: "Pre\u00E7o m\u00E9dio pago" }), _jsx("strong", { className: "num", children: fmtBRL(agg.avg) })] }), _jsxs("div", { className: "cmp-linha", children: [_jsx("span", { children: "Total gasto" }), _jsx("strong", { className: "num", children: fmtBRL(agg.totalGasto) })] })] })) : (_jsx("p", { className: "muted", children: "Sem abastecimentos registrados para este posto." })) }), agg && _jsx(RecordsList, { records: agg.records })] }));
}
function Diferenca({ rotulo, a, b, fmt, menorEMelhor, vence }) {
    if (a === null || b === null) {
        return (_jsxs("div", { className: "dif", children: [_jsx("span", { className: "dif-rotulo", children: rotulo }), _jsx("span", { className: "dif-res muted", children: "Dado insuficiente para comparar" })] }));
    }
    const d = a - b;
    const venceA = menorEMelhor ? d < 0 : d > 0;
    const lado = d === 0 ? null : venceA ? "A" : "B";
    const pct = Math.abs(d) / Math.max(Math.abs(a), Math.abs(b)) * 100;
    return (_jsxs("div", { className: "dif", children: [_jsx("span", { className: "dif-rotulo", children: rotulo }), lado === null ? (_jsxs("span", { className: "dif-res muted", children: ["Empate \u00B7 ", _jsx("span", { className: "num", children: fmt(a) })] })) : (_jsxs("span", { className: "dif-res", children: [_jsxs("strong", { className: `lado-${lado}`, children: ["Posto ", lado] }), " ", vence, " \u00B7 diferen\u00E7a de ", _jsx("span", { className: "num", children: fmt(Math.abs(d)) }), " (", _jsxs("span", { className: "num", children: [pct.toFixed(1).replace(".", ","), "%"] }), ")"] }))] }));
}
export function CompararPage() {
    const { postos, abastecimentos } = useDataset();
    const { get, set } = useParams2();
    const idA = get("a") ?? "";
    const idB = get("b") ?? "";
    const pA = postos.find((p) => p.id === idA) ?? null;
    const pB = postos.find((p) => p.id === idB) ?? null;
    const agg = useMemo(() => buildAgg(abastecimentos.rows, abastecimentos.servicoPadrao), [abastecimentos]);
    const aggDe = (p) => (p?.histKey ? agg.find((e) => e.key === p.histKey) ?? null : null);
    const aA = aggDe(pA);
    const aB = aggDe(pB);
    return (_jsxs(_Fragment, { children: [_jsxs(PageHead, { titulo: "Comparar postos", children: ["Escolha dois postos para ver pre\u00E7os e hist\u00F3rico de ", abastecimentos.servicoPadrao.toLowerCase(), " lado a lado."] }), _jsxs("div", { className: "seletores", children: [_jsx(Seletor, { id: "cmp-a", rotulo: "Posto A", valor: idA, onChange: (v) => set({ a: v }) }), _jsx("button", { type: "button", className: "btn-icone btn-troca", "aria-label": "Trocar A e B", disabled: !idA && !idB, onClick: () => set({ a: idB, b: idA }), children: _jsx(ArrowLeftRight, { size: 18, "aria-hidden": "true" }) }), _jsx(Seletor, { id: "cmp-b", rotulo: "Posto B", valor: idB, onChange: (v) => set({ b: v }) })] }), !pA || !pB ? (_jsxs("div", { className: "vazio vazio-grande", children: [_jsx(ArrowLeftRight, { size: 28, "aria-hidden": "true" }), _jsx("p", { children: "Escolha dois postos acima para ver a compara\u00E7\u00E3o." })] })) : pA.id === pB.id ? (_jsx("div", { className: "vazio vazio-grande", children: _jsx("p", { children: "Escolha dois postos diferentes para comparar." }) })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "cmp-grade", children: [_jsx(Lado, { lado: "A", posto: pA, agg: aA }), _jsx(Lado, { lado: "B", posto: pB, agg: aB })] }), _jsxs("section", { className: "cmp-resumo", "aria-label": "Resumo da compara\u00E7\u00E3o", children: [_jsx("h2", { children: "Compara\u00E7\u00E3o" }), _jsx(Diferenca, { rotulo: "Pre\u00E7o S-500", a: pA.s500, b: pB.s500, fmt: fmtBRL, menorEMelhor: true, vence: "mais barato" }), _jsx(Diferenca, { rotulo: "Pre\u00E7o S-10", a: pA.s10, b: pB.s10, fmt: fmtBRL, menorEMelhor: true, vence: "mais barato" }), aA && aB && (_jsxs(_Fragment, { children: [_jsx(Diferenca, { rotulo: "Pre\u00E7o m\u00E9dio pago (hist\u00F3rico)", a: aA.avg, b: aB.avg, fmt: fmtBRL, menorEMelhor: true, vence: "pagou menos" }), _jsx(Diferenca, { rotulo: "Total de abastecimentos", a: aA.count, b: aB.count, fmt: (v) => `${fmtNum(v).replace(",00", "")}x`, menorEMelhor: false, vence: "com mais abastecimentos" })] }))] })] }))] }));
}
