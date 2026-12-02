import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { fmtBRL, fmtDateLong, fmtLitros, plural } from "../lib/format";
function Linha({ r }) {
    const quando = fmtDateLong(r.dataISO) + (r.hora ? ` · ${r.hora.slice(0, 5)}` : "");
    const temTotal = r.valorTotal !== null;
    return (_jsxs("li", { className: "reg", children: [_jsxs("div", { className: "reg-top", children: [_jsx("span", { className: "reg-quando", children: quando }), _jsx("span", { className: "reg-total num", children: fmtBRL(temTotal ? r.valorTotal : r.valor) })] }), r.motorista && _jsx("div", { className: "reg-motorista", children: r.motorista }), temTotal && (_jsxs("div", { className: "reg-sub num", children: [r.quantidade !== null && `${fmtLitros(r.quantidade)} · `, fmtBRL(r.valor), "/L"] }))] }));
}
/** Lista de abastecimentos, recolhida por padrão (mais recente primeiro). */
export function RecordsList({ records }) {
    const [aberto, setAberto] = useState(false);
    const id = useId();
    const rotulo = `Ver ${plural(records.length, "abastecimento", "abastecimentos")}`;
    return (_jsxs("div", { className: "records", children: [_jsxs("button", { type: "button", className: "btn btn-block", "aria-expanded": aberto, "aria-controls": id, onClick: () => setAberto((a) => !a), children: [aberto ? "Ocultar abastecimentos" : rotulo, _jsx(ChevronDown, { size: 16, "aria-hidden": "true", className: aberto ? "girar" : "" })] }), aberto && (_jsx("ul", { className: "records-list", id: id, children: records
                    .slice()
                    .reverse()
                    .map((r, i) => (_jsx(Linha, { r: r }, `${r.dataISO}-${r.hora}-${i}`))) }))] }));
}
