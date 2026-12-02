import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { DadosAbastecimento, Posto, SnapshotPrecos } from "./types";
import { calcularKpis, montarPostos, type Kpis } from "./aggregate";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

/** De quanto em quanto tempo uma aba aberta e visível confere se há dados novos. */
export const INTERVALO_ATUALIZACAO_MS = 5 * 60 * 1000;

/** Texto bruto do arquivo. O navegador revalida (cache "no-cache"), então sem mudança a resposta é só um 304. */
async function getTexto(path: string): Promise<string> {
  const res = await fetch(`${BASE}${path}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Falha ao carregar ${path} (${res.status})`);
  return res.text();
}

/** Os estados não são mais subdivididos: MG-N/MG-C/MG-S viram "MG", BA-N/BA-S viram "BA". */
const ESTADOS: Record<string, { sigla: string; nome: string }> = {
  "MG-N": { sigla: "MG", nome: "Minas Gerais" },
  "MG-C": { sigla: "MG", nome: "Minas Gerais" },
  "MG-S": { sigla: "MG", nome: "Minas Gerais" },
  "BA-N": { sigla: "BA", nome: "Bahia" },
  "BA-S": { sigla: "BA", nome: "Bahia" },
};

export function unirRegioes(snap: SnapshotPrecos): SnapshotPrecos {
  const porSigla = new Map<string, SnapshotPrecos["regioes"][number]>();
  for (const r of snap.regioes) {
    const e = ESTADOS[r.sigla] ?? { sigla: r.sigla, nome: r.nome };
    const alvo = porSigla.get(e.sigla) ?? { ...r, sigla: e.sigla, nome: e.nome, postos: [] };
    alvo.postos = [...alvo.postos, ...r.postos];
    porSigla.set(e.sigla, alvo);
  }
  return { ...snap, regioes: [...porSigla.values()] };
}

export interface Dataset {
  atual: SnapshotPrecos;
  anterior: SnapshotPrecos | null;
  abastecimentos: DadosAbastecimento;
  postos: Posto[];
  kpis: Kpis;
}

/** Baixa tudo e monta o dataset. `assinatura` identifica o conteúdo: igual = nada mudou nos dados. */
async function carregarDataset(): Promise<{ dataset: Dataset; assinatura: string }> {
  const textoIdx = await getTexto("/data/precos/index.json");
  const datas = [...(JSON.parse(textoIdx) as { snapshots: string[] }).snapshots].sort();
  if (!datas.length) throw new Error("Nenhum snapshot de preços encontrado.");
  const [textoAtual, textoAnterior, textoAbast, textoAvisos] = await Promise.all([
    getTexto(`/data/precos/${datas[datas.length - 1]}.json`),
    datas.length > 1 ? getTexto(`/data/precos/${datas[datas.length - 2]}.json`) : Promise.resolve(""),
    getTexto("/data/abastecimentos.json"),
    // os avisos são opcionais: sem o arquivo, nenhum posto recebe etiqueta
    getTexto("/data/avisos.json").catch(() => '{"naoAbastecemos":[]}'),
  ]);
  const atual = unirRegioes(JSON.parse(textoAtual) as SnapshotPrecos);
  const anterior = textoAnterior ? unirRegioes(JSON.parse(textoAnterior) as SnapshotPrecos) : null;
  const abastecimentos = JSON.parse(textoAbast) as DadosAbastecimento;
  const avisos = JSON.parse(textoAvisos) as { naoAbastecemos: string[] };
  const postos = montarPostos(atual, anterior, abastecimentos, avisos.naoAbastecemos);
  return {
    dataset: { atual, anterior, abastecimentos, postos, kpis: calcularKpis(postos) },
    assinatura: [textoIdx, textoAtual, textoAnterior, textoAbast, textoAvisos].join("\u0001"),
  };
}

type Estado = { status: "carregando" } | { status: "erro"; mensagem: string } | { status: "ok"; dataset: Dataset };

const Ctx = createContext<Estado>({ status: "carregando" });

export function DataProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ status: "carregando" });

  useEffect(() => {
    let cancelado = false;
    let assinaturaAtual = "";

    const atualizar = async (inicial: boolean) => {
      try {
        const { dataset, assinatura } = await carregarDataset();
        if (cancelado || assinatura === assinaturaAtual) return;
        assinaturaAtual = assinatura;
        setEstado({ status: "ok", dataset });
      } catch (e) {
        // numa atualização em segundo plano, um erro de rede não derruba o que já está na tela
        if (!cancelado && inicial) setEstado({ status: "erro", mensagem: e instanceof Error ? e.message : "Erro desconhecido ao carregar os dados." });
      }
    };

    const seVisivel = () => {
      if (document.visibilityState === "visible") void atualizar(false);
    };

    void atualizar(true);
    const timer = window.setInterval(seVisivel, INTERVALO_ATUALIZACAO_MS);
    document.addEventListener("visibilitychange", seVisivel);
    return () => {
      cancelado = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", seVisivel);
    };
  }, []);

  return <Ctx.Provider value={estado}>{children}</Ctx.Provider>;
}

export function useEstadoDados(): Estado {
  return useContext(Ctx);
}

/** Só pode ser usado dentro de telas renderizadas depois do carregamento. */
export function useDataset(): Dataset {
  const e = useContext(Ctx);
  if (e.status !== "ok") throw new Error("useDataset usado antes dos dados carregarem");
  return e.dataset;
}

export function usePostoPorId(id: string | null): Posto | null {
  const { postos } = useDataset();
  return useMemo(() => (id ? postos.find((p) => p.id === id) ?? null : null), [postos, id]);
}
