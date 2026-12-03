"""Atualiza o S-10 com o mapa "Onde comprar" da Ticketlog (maps.goodcard.com.br), a fonte mais atual.

Uso:
    python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv --sem-gravar   # só mostra
    python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv                # grava o snapshot de hoje

O arquivo vem de scripts/mapa_extrair.js (rodado no console do mapa aberto pelo Sou Log+, logado), ou do robô
scripts/atualizar_mapa.py: uma linha por posto, com campos separados por ";":  UF CIDADE;nome do posto;preço do
S-10;data e hora da atualização do preço (ex.: "MG GOVERNADOR VALADARES;Posto Pinheiros;6,60;01/12/2026 11:29").

Regras:
  - Só o S-10 Comum. O S-500 não é tocado.
  - Parte do snapshot mais recente até a data e troca o S-10 dos postos que casam por nome e estado.
  - Sem --max-dias, o preço do mapa vale qualquer que seja a idade (é a única fonte); com --max-dias N, preços
    mais velhos que N dias são ignorados e o posto mantém o que tinha. O relatório sempre lista os preços com mais
    de 7 dias, para você ver o que está defasado.
  - O preço precisa ser plausível (R$ 5,00 a R$ 11,00). Nomes que não casam sozinhos: scripts/apelidos_ticketlog.json.
  - O mapa às vezes lista TODOS os postos das nossas cidades (centenas), não só os da rede. Por isso só entram as
    linhas dos postos da tabela (mesmo nome, estado e cidade) e as dos postos do histórico de abastecimentos que
    não estão na tabela (esses viram "extras", que o site mostra nos postos "fora da tabela"). O resto é descartado.
"""
import argparse
import re
import sys
from collections import Counter
from datetime import date, datetime

from atualizar_precos_portal import normalizar
from comum import DADOS, RAIZ, gravar_json, ler_json, limpar, numero, sem_acento
from importar_precos_ticketlog import UF_DA_REGIAO, motivo_descarte, sobrepor

ARQ_APELIDOS = RAIZ / "scripts" / "apelidos_ticketlog.json"
AVISO_IDADE_DIAS = 7


def ler_linhas(texto: str) -> list[dict]:
    """Linhas "UF CIDADE;nome;preço;data hora" do arquivo extraído do mapa."""
    linhas = []
    for bruta in texto.splitlines():
        partes = [limpar(p) for p in bruta.split(";")]
        if len(partes) < 4:
            continue
        uf, _, cidade = partes[0].partition(" ")
        try:
            data = datetime.strptime(partes[3].split(" ")[0], "%d/%m/%Y").date()
        except ValueError:
            data = None
        linhas.append({"nome": partes[1], "cidade": cidade, "uf": uf, "preco": numero(partes[2]), "data": data})
    return linhas


def mesma_cidade(s: str | None) -> str:
    """Cidade comparável: sem acento, maiúsculas, "Gov." = "Governador", só letras e números."""
    s = re.sub(r"\bGOV\b\.?", "GOVERNADOR", sem_acento(s or "").upper())
    return re.sub(r"[^A-Z0-9]+", " ", s).strip()


def so_os_nossos(linhas: list[dict], base: dict, apelidos: dict, nomes_historico: set[str]) -> list[dict]:
    """Das linhas do mapa, fica só com as dos nossos postos (na ordem em que vieram):
      - posto da tabela: mesmo nome, mesmo estado e, se a tabela sabe a cidade, mesma cidade;
      - posto do histórico de abastecimentos fora da tabela: só se o nome aparece numa linha só (com dois postos
        de mesmo nome no mapa não dá para saber qual é o nosso).
    """
    chave = lambda nome: apelidos.get(normalizar(nome), normalizar(nome))
    tabela = {normalizar(p["nome"]): (UF_DA_REGIAO.get(r["sigla"], ""), mesma_cidade(p.get("cidade"))) for r in base["regioes"] for p in r["postos"]}
    historico = {chave(n) for n in nomes_historico} - tabela.keys()
    vezes = Counter(chave(t["nome"]) for t in linhas)
    ficam = []
    for t in linhas:
        k = chave(t["nome"])
        if k in tabela:
            uf, cidade = tabela[k]
            if (not uf or t["uf"] == uf) and (not cidade or mesma_cidade(t["cidade"]) == cidade):
                ficam.append(t)
        elif k in historico and vezes[k] == 1:
            ficam.append(t)
    return ficam


def nomes_do_historico() -> set[str]:
    """Nomes dos postos onde a frota já abasteceu (public/data/abastecimentos.json)."""
    arq = DADOS / "abastecimentos.json"
    return {r["estabNome"] for r in ler_json(arq)["rows"]} if arq.exists() else set()


def processar(linhas: list[dict], data_iso: str, max_dias: int | None, gravar: bool) -> dict:
    """Aplica a leitura do mapa sobre o snapshot mais recente. Devolve o relatório (e grava, se gravar=True)."""
    hoje = date.fromisoformat(data_iso)
    idx_path = DADOS / "precos" / "index.json"
    idx = ler_json(idx_path)
    bases = [d for d in idx["snapshots"] if d <= data_iso]
    if not bases:
        raise ValueError("Não há snapshot anterior para usar de base.")
    base = ler_json(DADOS / "precos" / f"{bases[-1]}.json")
    apelidos = ler_json(ARQ_APELIDOS) if ARQ_APELIDOS.exists() else {}

    todas = len(linhas)
    linhas = so_os_nossos(linhas, base, apelidos, nomes_do_historico())
    snap, rel = sobrepor(base, linhas, hoje, max_dias, apelidos)
    snap["atualizadoEm"] = data_iso
    snap["origem"] = "mapa"
    rel["antigos"] = sorted(
        ((t["nome"], (hoje - t["data"]).days) for t in linhas if t["data"] and motivo_descarte(t, hoje, None) is None and (hoje - t["data"]).days > AVISO_IDADE_DIAS),
        key=lambda x: -x[1],
    )
    rel["lidos"] = len(linhas)
    rel["descartados"] = todas - len(linhas)
    rel["base"] = bases[-1]
    rel["implausiveis"] = sum(1 for t in linhas if motivo_descarte(t, hoje, None) == "preço fora do plausível")
    if gravar:
        gravar_json(DADOS / "precos" / f"{data_iso}.json", snap)
        idx["snapshots"] = sorted(set(idx["snapshots"]) | {data_iso})
        gravar_json(idx_path, idx)
    return rel


def imprimir(rel: dict, data_iso: str) -> None:
    outros = f"; {rel['descartados']} linhas de outros postos descartadas" if rel["descartados"] else ""
    print(f"Mapa de {data_iso}: {rel['lidos']} postos nossos lidos{outros} (base: snapshot de {rel['base']}).")
    print(f"  S-10 atualizado em {len(rel['atualizados'])} postos da tabela ({len(rel['mudaram'])} com preço diferente do que o site tinha).")
    if rel["velhos"]:
        print(f"  Ignorados por preço velho ou inválido ({len(rel['velhos'])}): " + "; ".join(f"{n} ({m})" for n, m in rel["velhos"]))
    if rel["sem_linha"]:
        print(f"  Postos da tabela SEM linha no mapa ({len(rel['sem_linha'])}): {', '.join(rel['sem_linha'])}")
    if rel["extras"]:
        print(f"  Postos fora da tabela com S-10 ({len(rel['extras'])}): {', '.join(rel['extras'])}")
    if rel["antigos"]:
        print(f"  Atenção, preços do mapa com mais de {AVISO_IDADE_DIAS} dias ({len(rel['antigos'])}): " + "; ".join(f"{n} ({d} dias)" for n, d in rel["antigos"]))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("arquivo")
    ap.add_argument("--data", default=date.today().isoformat(), help="data do snapshot (AAAA-MM-DD); padrão: hoje")
    ap.add_argument("--max-dias", type=int, default=None, help="ignora preços mais velhos que N dias (padrão: sem limite)")
    ap.add_argument("--sem-gravar", action="store_true")
    args = ap.parse_args()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.data):
        sys.exit("--data deve estar no formato AAAA-MM-DD")

    with open(args.arquivo, encoding="utf8") as f:
        linhas = ler_linhas(f.read())
    if not linhas:
        sys.exit("Nenhuma linha válida no arquivo: confira se ele veio de scripts/mapa_extrair.js.")
    try:
        rel = processar(linhas, args.data, args.max_dias, gravar=not args.sem_gravar)
    except ValueError as e:
        sys.exit(str(e))
    imprimir(rel, args.data)
    print("Nada gravado (--sem-gravar)." if args.sem_gravar else f"Gravado em public/data/precos/{args.data}.json")


if __name__ == "__main__":
    main()
