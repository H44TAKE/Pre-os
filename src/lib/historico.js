/** Preço médio ponderado pela quantidade; sem quantidade, média simples. Ignora registros sem preço unitário. */
export function precoMedio(rs) {
    const comPreco = rs.filter((r) => r.valor > 0);
    if (!comPreco.length)
        return null;
    const comQtd = comPreco.filter((r) => (r.quantidade ?? 0) > 0);
    if (comQtd.length) {
        const litros = comQtd.reduce((s, r) => s + r.quantidade, 0);
        return comQtd.reduce((s, r) => s + r.valor * r.quantidade, 0) / litros;
    }
    return comPreco.reduce((s, r) => s + r.valor, 0) / comPreco.length;
}
const somaQtd = (rs) => rs.reduce((s, r) => s + (r.quantidade ?? 0), 0);
const gastoDe = (r) => (r.valorTotal !== null ? r.valorTotal : r.valor);
export function estatPosto(e) {
    const temPreco = e.max > 0;
    const datas = Object.keys(e.byDate).sort();
    const serie = datas.map((d) => e.byDate[d]);
    const ultimo = e.records[e.records.length - 1];
    return {
        key: e.key,
        nome: e.nome,
        count: e.count,
        quantidade: somaQtd(e.records),
        gasto: e.totalGasto,
        medio: precoMedio(e.records),
        min: temPreco ? e.min : null,
        max: temPreco ? e.max : null,
        ultimo: temPreco ? ultimo.valor : null,
        ultimaData: ultimo.dataISO,
        variacao: temPreco && serie.length > 1 ? serie[serie.length - 1] - serie[0] : null,
        serie,
    };
}
export function kpisHistorico(postos) {
    const rs = postos.flatMap((p) => p.records);
    return { registros: rs.length, quantidade: somaQtd(rs), gasto: rs.reduce((s, r) => s + gastoDe(r), 0), medio: precoMedio(rs), postos: postos.length };
}
/** Por dia: preço médio, menor e maior da rede, considerando os postos informados. */
export function serieRede(postos, datas) {
    const porDia = new Map();
    for (const p of postos)
        for (const r of p.records)
            if (r.valor > 0)
                porDia.set(r.dataISO, [...(porDia.get(r.dataISO) ?? []), r]);
    const pega = (fn) => datas.map((d) => (porDia.has(d) ? fn(porDia.get(d)) : null));
    return {
        media: pega(precoMedio),
        min: pega((rs) => Math.min(...rs.map((r) => r.valor))),
        max: pega((rs) => Math.max(...rs.map((r) => r.valor))),
    };
}
