const brl = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function fmtBRL(v) {
    if (v === null || v === undefined || !isFinite(v))
        return "—";
    return "R$ " + brl.format(v);
}
/** Valor sem o símbolo, para colunas de tabela */
export function fmtNum(v) {
    if (v === null || v === undefined || !isFinite(v))
        return "—";
    return brl.format(v);
}
export function fmtLitros(v) {
    return brl.format(v) + " L";
}
export function fmtDateShort(iso) {
    const [, m, d] = iso.split("-");
    return `${d}/${m}`;
}
export function fmtDateLong(iso) {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
}
export function fmtDelta(v) {
    const s = v > 0 ? "+" : v < 0 ? "−" : "";
    return s + brl.format(Math.abs(v));
}
export function plural(n, um, varios) {
    return `${n} ${n === 1 ? um : varios}`;
}
