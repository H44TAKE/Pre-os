import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Download, LoaderCircle } from "lucide-react";
import { useDataset } from "../lib/data";
import { fmtDateLong, fmtDateShort, fmtNum, plural } from "../lib/format";
import { AVISO_DIAS, corDoPreco, diasEntre, MAX_DIAS, montarTabela, type EstadoTabela, type FontePreco } from "../lib/tabela";
import { useParams2 } from "../hooks/useParam";
import { PageHead } from "../components/ui";

const ROTULO_FONTE: Record<FontePreco, string> = { mapa: "mapa", abastecimento: "abastec.", tabela: "tabela" };
const TITULO_FONTE: Record<FontePreco, string> = {
  mapa: "Preço informado pelo posto no mapa “Onde comprar” da Ticketlog",
  abastecimento: "Preço do último abastecimento da frota neste posto",
  tabela: "Preço da tabela (portal/PDF), sem data",
};

function CartaoEstado({ estado, referencia, comData }: { estado: EstadoTabela; referencia: string; comData: boolean }) {
  const { set } = useParams2();
  return (
    <section className="cartaz-card">
      <header>
        <span className="cartaz-uf">{estado.sigla}</span>
        <h3>{estado.nome}</h3>
        <em>{plural(estado.total, "posto", "postos")}</em>
      </header>
      <table>
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Posição</span>
            </th>
            <th scope="col">Posto</th>
            <th scope="col">Diesel S-10</th>
            {comData && <th scope="col">Preço de</th>}
          </tr>
        </thead>
        <tbody>
          {estado.grupos.map((g) => (
            <GrupoLinhas key={g.titulo} grupo={g} referencia={referencia} comData={comData} abrir={(id) => set({ posto: id }, { push: true })} />
          ))}
        </tbody>
      </table>
    </section>
  );
}

function GrupoLinhas({ grupo, referencia, comData, abrir }: { grupo: EstadoTabela["grupos"][number]; referencia: string; comData: boolean; abrir: (id: string) => void }) {
  const n = grupo.linhas.length;
  const faixa = grupo.menor === grupo.maior ? `R$ ${fmtNum(grupo.menor)}` : `de R$ ${fmtNum(grupo.menor)} a R$ ${fmtNum(grupo.maior)}`;
  return (
    <>
      <tr className="cartaz-br">
        <th colSpan={comData ? 4 : 3} scope="colgroup">
          <span className="cartaz-placa">{grupo.titulo}</span>
          <small>
            {plural(n, "posto", "postos")} · {faixa}
          </small>
        </th>
      </tr>
      {grupo.linhas.map((l, i) => {
        const velho = l.data !== null && diasEntre(l.data, referencia) > AVISO_DIAS;
        const classes = [i === 0 && n > 1 ? "cartaz-top" : "", i % 2 === 1 ? "cartaz-par" : ""].filter(Boolean).join(" ");
        return (
          <tr key={l.posto.id} className={classes || undefined} onClick={() => abrir(l.posto.id)}>
            <td className="cartaz-pos">{i + 1}</td>
            <td className="cartaz-posto">
              <button type="button" onClick={(e) => { e.stopPropagation(); abrir(l.posto.id); }} aria-label={`Ver detalhes de ${l.posto.nome}`}>
                {l.posto.nome}
              </button>
              <small>
                {l.posto.cidade} · {l.posto.rodovia}
              </small>
            </td>
            <td className="cartaz-preco num" style={{ color: corDoPreco(l.s10, grupo.menor) }}>
              R$ {fmtNum(l.s10)}
            </td>
            {comData && (
              <td className={`cartaz-data num${velho ? " cartaz-velho" : ""}`} title={TITULO_FONTE[l.fonte]}>
                {l.data ? fmtDateShort(l.data) : "—"}
                <small>{ROTULO_FONTE[l.fonte]}</small>
              </td>
            )}
          </tr>
        );
      })}
    </>
  );
}

export function TabelaPage() {
  const { postos, abastecimentos, atual } = useDataset();
  const tabela = useMemo(() => montarTabela(postos, abastecimentos.rows, atual.atualizadoEm), [postos, abastecimentos, atual]);
  const cartaz = useRef<HTMLDivElement>(null);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const grandes = tabela.estados.filter((e) => e.total >= 3);
  const pequenos = tabela.estados.filter((e) => e.total < 3);

  async function baixarImagem() {
    const el = cartaz.current;
    if (!el || exportando) return;
    setErro(null);
    // a imagem sai sempre no formato largo (2 colunas), mesmo no celular
    flushSync(() => setExportando(true));
    try {
      const { toPng } = await import("html-to-image");
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const url = await toPng(el, { pixelRatio: 2, cacheBust: true, width: el.offsetWidth, height: el.offsetHeight });
      const a = document.createElement("a");
      a.href = url;
      a.download = `tabela-diesel-s10-${tabela.referencia}.png`;
      a.click();
    } catch {
      setErro("Não foi possível gerar a imagem. Tente de novo.");
    } finally {
      setExportando(false);
    }
  }

  return (
    <>
      <PageHead titulo="Tabela S-10">
        Por estado e BR, do mais barato ao mais caro. Cada posto mostra o preço mais recente: o do mapa “Onde comprar” da Ticketlog ou o do último
        abastecimento da frota, o que for mais novo. A imagem baixada sai sem a coluna “Preço de”.
      </PageHead>

      <div className="tabela-acoes">
        <button type="button" className="btn btn-primario" onClick={baixarImagem} disabled={exportando}>
          {exportando ? <LoaderCircle size={16} className="girando" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
          {exportando ? "Gerando imagem…" : "Baixar imagem"}
        </button>
        {erro && (
          <span className="tabela-erro" role="alert">
            {erro}
          </span>
        )}
        {tabela.foraPorIdade.length > 0 && (
          <span className="muted tabela-nota">
            Fora da tabela, com preço de mais de {MAX_DIAS} dias: {tabela.foraPorIdade.join(", ")}.
          </span>
        )}
      </div>

      <div className="cartaz-moldura">
        <div ref={cartaz} className={`cartaz${exportando ? " cartaz-exportando" : ""}`}>
          <header className="cartaz-topo">
            <h2>
              Diesel <span>S-10</span> mais barato
            </h2>
            <p>
              por estado e BR · do mais barato ao mais caro
              <br />
              <b>Preços de {fmtDateLong(tabela.referencia)}</b>
            </p>
          </header>
          <div className="cartaz-grade">
            {grandes.map((e) => (
              <CartaoEstado key={e.sigla} estado={e} referencia={tabela.referencia} comData={!exportando} />
            ))}
          </div>
          {pequenos.length > 0 && (
            <div className="cartaz-baixo">
              {pequenos.map((e) => (
                <CartaoEstado key={e.sigla} estado={e} referencia={tabela.referencia} comData={!exportando} />
              ))}
            </div>
          )}
          <footer className="cartaz-rodape">
            {exportando ? (
              <>Rede HG · preço mais recente de cada posto: o do mapa “Onde comprar” da Ticketlog ou o do último abastecimento da frota</>
            ) : (
              <>
                Rede HG · “Preço de” é o dia do preço mais recente: <b>mapa</b> = informado pelo posto no mapa “Onde comprar” da Ticketlog; <b>abastec.</b> =
                último abastecimento da frota · em laranja: mais de {AVISO_DIAS} dias
              </>
            )}
          </footer>
        </div>
      </div>
    </>
  );
}
