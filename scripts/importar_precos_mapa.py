"""Atualiza o S-10 com o mapa "Onde comprar" da Ticketlog (maps.goodcard.com.br), a fonte mais atual.

Uso:
    python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv --sem-gravar   # só mostra
    python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv                # grava o snapshot de hoje

O arquivo vem de scripts/mapa_extrair.js (rodado no console do mapa aberto pelo Sou Log+, logado): uma linha por
posto, com campos separados por ";":  UF CIDADE;nome do posto;preço do S-10;data e hora da atualização do preço
(ex.: "MG GOVERNADOR VALADARES;Posto Pinheiros;6,60;01/12/2026 11:29").

Regras:
  - Só o S-10 Comum. O S-500 não é tocado.
  - Parte do snapshot mais recente até a data e troca o S-10 dos postos que casam por nome e estado.
  - Sem --max-dias, o preço do mapa vale qualquer que seja a idade (é a única fonte); com --max-dias N, preços
    mais velhos que N dias são ignorados e o posto mantém o que tinha. O relatório sempre lista os preços com mais
    de 7 dias, para você ver o que está defasado.
  - O preço precisa ser plausível (R$ 5,00 a R$ 11,00). Nomes que não casam sozinhos: scripts/apelidos_ticketlog.json.
  - Postos que o mapa tem e a tabela não (os "fora da tabela") entram em "extras".
"""
import argparse
import re
import sys
from datetime import date, datetime

from comum import DADOS, RAIZ, gravar_json, ler_json, limpar, numero
from importar_precos_ticketlog import motivo_descarte, sobrepor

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


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("arquivo")
    ap.add_argument("--data", default=date.today().isoformat(), help="data do snapshot (AAAA-MM-DD); padrão: hoje")
    ap.add_argument("--max-dias", type=int, default=None, help="ignora preços mais velhos que N dias (padrão: sem limite)")
    ap.add_argument("--sem-gravar", action="store_true")
    args = ap.parse_args()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", args.data):
        sys.exit("--data deve estar no formato AAAA-MM-DD")
    hoje = date.fromisoformat(args.data)

    with open(args.arquivo, encoding="utf8") as f:
        linhas = ler_linhas(f.read())
    if not linhas:
        sys.exit("Nenhuma linha válida no arquivo: confira se ele veio de scripts/mapa_extrair.js.")

    idx_path = DADOS / "precos" / "index.json"
    idx = ler_json(idx_path)
    bases = [d for d in idx["snapshots"] if d <= args.data]
    if not bases:
        sys.exit("Não há snapshot anterior para usar de base.")
    base = ler_json(DADOS / "precos" / f"{bases[-1]}.json")
    apelidos = ler_json(ARQ_APELIDOS) if ARQ_APELIDOS.exists() else {}

    snap, rel = sobrepor(base, linhas, hoje, args.max_dias, apelidos)
    snap["atualizadoEm"] = args.data
    snap["origem"] = "mapa"

    antigos = sorted(
        ((t["nome"], (hoje - t["data"]).days) for t in linhas if t["data"] and motivo_descarte(t, hoje, None) is None and (hoje - t["data"]).days > AVISO_IDADE_DIAS),
        key=lambda x: -x[1],
    )
    print(f"Mapa de {args.data}: {len(linhas)} postos lidos (base: snapshot de {bases[-1]}).")
    print(f"  S-10 atualizado em {len(rel['atualizados'])} postos da tabela ({len(rel['mudaram'])} com preço diferente do que o site tinha).")
    if rel["velhos"]:
        print(f"  Ignorados por preço velho ou inválido ({len(rel['velhos'])}): " + "; ".join(f"{n} ({m})" for n, m in rel["velhos"]))
    if rel["sem_linha"]:
        print(f"  Postos da tabela SEM linha no mapa ({len(rel['sem_linha'])}): {', '.join(rel['sem_linha'])}")
    if rel["extras"]:
        print(f"  Postos fora da tabela com S-10 ({len(rel['extras'])}): {', '.join(rel['extras'])}")
    if antigos:
        print(f"  Atenção, preços do mapa com mais de {AVISO_IDADE_DIAS} dias ({len(antigos)}): " + "; ".join(f"{n} ({d} dias)" for n, d in antigos))
    if args.sem_gravar:
        print("Nada gravado (--sem-gravar).")
        return
    gravar_json(DADOS / "precos" / f"{args.data}.json", snap)
    idx["snapshots"] = sorted(set(idx["snapshots"]) | {args.data})
    gravar_json(idx_path, idx)
    print(f"Gravado em public/data/precos/{args.data}.json")


if __name__ == "__main__":
    main()
