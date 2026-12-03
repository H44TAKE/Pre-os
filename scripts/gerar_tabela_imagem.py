"""Gera uma imagem (PNG) com o preço do S-10 dos postos, por estado e, dentro do estado, por BR, para os caminhoneiros.

Uso:
    python scripts/gerar_tabela_imagem.py                 # usa o snapshot mais recente
    python scripts/gerar_tabela_imagem.py --saida minha.png

Em cada BR, os postos vão do mais barato ao mais caro. As BRs com um posto só ficam juntas em "Outras BRs".
Posto em avenida de cidade (sem "BR" no endereço) entra na BR da cidade, pela lista BR_DA_CIDADE.
Não entram os postos sem preço de S-10 nem os com preço mais velho que MAX_DIAS.
Usa o Chrome instalado no computador para desenhar a imagem.
"""
import argparse
import html
import re
from collections import defaultdict
from datetime import date

from comum import DADOS, RAIZ, ler_json, sem_acento

ESTADOS = {"AL": "Alagoas", "BA": "Bahia", "ES": "Espírito Santo", "MG": "Minas Gerais", "TO": "Tocantins"}
UF = {"AL": "AL", "BA-N": "BA", "BA-S": "BA", "ES": "ES", "TO": "TO", "MG-N": "MG", "MG-C": "MG", "MG-S": "MG"}
MAX_DIAS = 30  # preço mais velho que isso não entra
AVISO_DIAS = 7  # mais velho que isso: a data aparece em laranja
# Postos em avenida (endereço sem "BR"): BR mais próxima, pela cidade (maiúsculas, sem acento).
BR_DA_CIDADE = {"VITORIA DA CONQUISTA": "BR 116", "MONTES CLAROS": "BR 135"}
OUTRAS = "Outras BRs"


def br_do_posto(p: dict) -> str | None:
    """"BR 116", "BR 050"... a partir do endereço; posto em avenida usa a BR da cidade; None se não souber."""
    m = re.search(r"\bBR[\s-]*(\d{2,3})\b", p.get("rodovia") or "", re.I)
    if m:
        return f"BR {int(m.group(1)):03d}"
    return BR_DA_CIDADE.get(sem_acento(p.get("cidade") or "").upper().strip())


def grupos_por_br(postos: list[dict]) -> list[tuple[str, list[dict]]]:
    """BRs com mais postos primeiro; as de um posto só (e os sem BR) juntas em "Outras BRs" no fim."""
    por_br: dict[str, list[dict]] = defaultdict(list)
    for p in postos:
        br = br_do_posto(p)
        if br is None:
            print(f"Aviso: não sei a BR de {p['nome']} ({p.get('cidade')}, {p.get('rodovia')}); vai para '{OUTRAS}'.")
        por_br[br or OUTRAS].append(p)
    principais = sorted(((br, ps) for br, ps in por_br.items() if br != OUTRAS and len(ps) > 1), key=lambda g: (-len(g[1]), g[0]))
    sozinhas = sorted(((br, ps) for br, ps in por_br.items() if br == OUTRAS or len(ps) == 1), key=lambda g: g[0])
    if principais and len(sozinhas) >= 2:
        return principais + [(OUTRAS, [p for _, ps in sozinhas for p in ps])]
    return principais + sozinhas


def brl(v) -> str:
    return "—" if v is None else f"{v:.2f}".replace(".", ",")


def dia_mes(iso: str | None) -> str:
    return f"{iso[8:10]}/{iso[5:7]}" if iso else ""


def velho(iso: str | None, hoje: date) -> bool:
    return bool(iso) and (hoje - date.fromisoformat(iso)).days > AVISO_DIAS


def cor(frac: float) -> str:
    """Verde (mais barato) até laranja/vermelho (mais caro do grupo)."""
    h = 145 - int(120 * frac)
    return f"hsl({h} 70% 38%)"


def carregar(nome_snapshot: str | None):
    idx = ler_json(DADOS / "precos" / "index.json")["snapshots"]
    dia = nome_snapshot or sorted(idx)[-1]
    snap = ler_json(DADOS / "precos" / f"{dia}.json")
    por_uf: dict[str, list[dict]] = {u: [] for u in ESTADOS}
    for r in snap["regioes"]:
        for p in r["postos"]:
            if p["s10"] is None:
                continue
            if p.get("s10Data") and (date.fromisoformat(snap["atualizadoEm"]) - date.fromisoformat(p["s10Data"])).days > MAX_DIAS:
                continue
            por_uf[UF.get(r["sigla"], r["sigla"])].append(p)
    return dia, snap, por_uf


def linhas_do_grupo(titulo: str, postos: list[dict], hoje: date) -> str:
    postos = sorted(postos, key=lambda p: (p["s10"], p["nome"]))
    menor, maior = postos[0]["s10"], postos[-1]["s10"]
    n = len(postos)
    faixa = f"R$ {brl(menor)}" if menor == maior else f"de R$ {brl(menor)} a R$ {brl(maior)}"
    linhas = [
        f"""<tr class="br"><td colspan="5"><span class="placa">{html.escape(titulo)}</span>"""
        f"""<small>{n} {'posto' if n == 1 else 'postos'} · {faixa}</small></td></tr>"""
    ]
    for i, p in enumerate(postos, 1):
        frac = min(1.0, (p["s10"] - menor) / 1.0)
        linhas.append(
            f"""<tr class="{'top' if i == 1 and n > 1 else ''}">
  <td class="pos">{i}</td>
  <td class="posto"><b>{html.escape(p['nome'])}</b><small>{html.escape(p['cidade'])} · {html.escape(p['rodovia'])}</small></td>
  <td class="preco" style="color:{cor(frac)}">R$ {brl(p['s10'])}</td>
  <td class="s500">R$ {brl(p['s500'])}</td>
  <td class="data{' velho' if velho(p.get('s10Data'), hoje) else ''}">{dia_mes(p.get('s10Data'))}</td>
</tr>"""
        )
    return "".join(linhas)


def cartao(uf: str, postos: list[dict], hoje: date) -> str:
    if not postos:
        return ""
    grupos = grupos_por_br(postos)
    n = len(postos)
    return f"""<section class="card">
<header><span class="uf">{uf}</span><h2>{ESTADOS[uf]}</h2><em>{n} {'posto' if n == 1 else 'postos'}</em></header>
<table>
<thead><tr><th></th><th>Posto</th><th>Diesel S-10</th><th>S-500</th><th>Preço de</th></tr></thead>
<tbody>{''.join(linhas_do_grupo(t, ps, hoje) for t, ps in grupos)}</tbody>
</table></section>"""


def pagina(dia: str, por_uf: dict) -> str:
    d = date.fromisoformat(dia)
    cartoes = {uf: cartao(uf, por_uf[uf], d) for uf in ESTADOS}
    return f"""<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<style>
*{{box-sizing:border-box;margin:0}}
body{{width:1572px;padding:36px;background:#0f2a1d;font-family:"Segoe UI",Arial,sans-serif;color:#10241a}}
.topo{{display:flex;align-items:center;justify-content:space-between;color:#fff;margin-bottom:26px}}
.topo h1{{font-size:46px;letter-spacing:-.5px}} .topo h1 span{{color:#7be495}}
.topo p{{font-size:22px;opacity:.85;text-align:right;line-height:1.35}}
.grade{{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start}}
.baixo{{display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;margin-top:24px;align-items:start}}
.card{{background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 6px 22px #0006}}
.card header{{display:flex;align-items:center;gap:14px;background:#17a34a;color:#fff;padding:16px 22px}}
.card .uf{{background:#fff;color:#14803c;font-weight:800;font-size:22px;border-radius:10px;padding:4px 12px}}
.card h2{{font-size:30px}} .card em{{margin-left:auto;font-style:normal;font-size:18px;opacity:.9}}
table{{width:100%;border-collapse:collapse}}
th{{font-size:14px;text-transform:uppercase;letter-spacing:.6px;color:#6b7f73;text-align:left;padding:10px 14px;background:#f1f6f2}}
th:nth-child(n+3){{text-align:right}}
td{{padding:11px 14px;border-top:1px solid #e6eee8;vertical-align:middle}}
tr:nth-child(even) td{{background:#fafcfa}}
tr.top td{{background:#eafaf0}}
tr.br td{{background:#dcefe2;border-top:2px solid #b9dcc5;padding:9px 14px}}
.placa{{display:inline-block;background:#14532d;color:#fff;font-weight:800;font-size:19px;letter-spacing:.5px;border-radius:8px;padding:3px 12px;margin-right:12px}}
tr.br small{{font-size:16px;color:#3d5a48;font-weight:600}}
.pos{{width:50px;font-size:24px;text-align:center;font-weight:700;color:#5b6f63}}
.posto b{{display:block;font-size:21px}} .posto small{{color:#6b7f73;font-size:15px}}
.preco{{text-align:right;font-size:30px;font-weight:800;white-space:nowrap}}
.s500{{text-align:right;font-size:18px;color:#5b6f63;white-space:nowrap}}
.data{{text-align:right;font-size:16px;color:#6b7f73;white-space:nowrap}} .data.velho{{color:#d9730d;font-weight:700}}
.baixo .posto b{{font-size:19px;white-space:nowrap}} .baixo .posto small{{font-size:14px}} .baixo .preco{{font-size:26px}}
footer{{margin-top:22px;color:#cfe9d8;font-size:17px;text-align:center}}
</style>
<body>
<div class="topo"><h1>Diesel <span>S-10</span> mais barato</h1>
<p>por estado e BR · do mais barato ao mais caro<br><b>Preços de {d.strftime('%d/%m/%Y')}</b></p></div>
<div class="grade">{cartoes['BA']}{cartoes['MG']}</div>
<div class="baixo">{cartoes['AL']}{cartoes['ES']}{cartoes['TO']}</div>
<footer>Rede HG · fonte: mapa “Onde comprar” da Ticketlog · “Preço de” é o dia em que o posto informou o valor (em laranja: mais de 7 dias)</footer>
</body></html>"""


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", help="snapshot (AAAA-MM-DD); padrão: o mais recente")
    ap.add_argument("--saida", help="arquivo PNG de saída")
    args = ap.parse_args()
    dia, _snap, por_uf = carregar(args.data)
    saida = args.saida or str(RAIZ / f"tabela-diesel-s10-{dia}.png")
    arq_html = RAIZ / "scripts" / "entrada" / "tabela.html"
    arq_html.write_text(pagina(dia, por_uf), encoding="utf8")

    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        try:
            nav = pw.chromium.launch(channel="chrome")
        except Exception:
            nav = pw.chromium.launch()
        pg = nav.new_page(viewport={"width": 1572, "height": 900}, device_scale_factor=2)
        pg.goto(arq_html.as_uri())
        pg.screenshot(path=saida, full_page=True)
        nav.close()
    print("Imagem salva em", saida)


if __name__ == "__main__":
    main()
