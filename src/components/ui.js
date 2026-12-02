import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowDownRight, ArrowUpRight, Ban, Equal } from "lucide-react";
import { fmtDelta } from "../lib/format";
const CORES_BANDEIRA = {
    BR: "#0c8a3e",
    IPIRANGA: "#d9531e",
    SHELL: "#c8272d",
    "REDE HG": "#17498a",
    TOTAL: "#0b3d91",
    "RIO BRANCO": "#0e7c86",
};
export function corBandeira(b) {
    return (b && CORES_BANDEIRA[b]) || "#5b6b82";
}
export function BandeiraTag({ bandeira }) {
    if (!bandeira)
        return _jsx("span", { className: "muted", children: "\u2014" });
    return (_jsxs("span", { className: "bandeira", children: [_jsx("span", { className: "bandeira-dot", style: { background: corBandeira(bandeira) }, "aria-hidden": "true" }), bandeira] }));
}
/** Etiqueta de aviso para postos em que a rede não abastece mais. */
export function AvisoNaoAbastece() {
    return (_jsxs("span", { className: "selo-aviso", title: "A rede n\u00E3o abastece mais neste posto", children: [_jsx(Ban, { size: 12, "aria-hidden": "true" }), "N\u00E3o abastecemos mais"] }));
}
/** Marca discreta: o S-10 veio da tabela anterior e não da leitura do mapa Ticketlog. */
export function FonteTabela() {
    return (_jsx("span", { className: "fonte-tabela", title: "Pre\u00E7o anterior da tabela: o mapa Ticketlog n\u00E3o tem pre\u00E7o deste posto", children: "tabela" }));
}
/** Variação de preço: queda é boa (verde), alta é ruim (vermelho). */
export function Delta({ valor, contra = "desde a atualização anterior" }) {
    if (valor === null)
        return _jsx("span", { className: "muted", children: "\u2014" });
    if (valor === 0)
        return (_jsxs("span", { className: "delta delta-zero", title: `Sem variação ${contra}`, children: [_jsx(Equal, { size: 14, "aria-hidden": "true" }), _jsx("span", { className: "num", children: "0,00" })] }));
    const sobe = valor > 0;
    const Icone = sobe ? ArrowUpRight : ArrowDownRight;
    return (_jsxs("span", { className: `delta ${sobe ? "delta-up" : "delta-down"}`, title: `${sobe ? "Subiu" : "Caiu"} ${contra}`, children: [_jsx(Icone, { size: 14, "aria-hidden": "true" }), _jsx("span", { className: "num", children: fmtDelta(valor) })] }));
}
export function Chips({ opcoes, valor, onChange, rotulo, }) {
    return (_jsx("div", { className: "chips", role: "group", "aria-label": rotulo, children: opcoes.map((o) => (_jsx("button", { type: "button", className: "chip", "aria-pressed": valor === o.valor, title: o.titulo, onClick: () => onChange(o.valor), children: o.rotulo }, o.valor))) }));
}
export function Switch({ ligado, onChange, rotulo }) {
    return _jsx("button", { type: "button", role: "switch", "aria-checked": ligado, "aria-label": rotulo, className: "switch", onClick: onChange });
}
export function PageHead({ titulo, children }) {
    return (_jsxs("div", { className: "page-head", children: [_jsx("h1", { children: titulo }), children && _jsx("div", { className: "page-head-sub", children: children })] }));
}
export function Vazio({ children }) {
    return _jsx("div", { className: "vazio", children: children });
}
