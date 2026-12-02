"""Robô do S-10 pelo mapa da Ticketlog: você faz só o login, ele faz o resto e publica.

Uso (normalmente pelo atalho "Atualizar preços" da área de trabalho):
    python scripts/atualizar_mapa.py

O que acontece:
  1. Abre um Chrome (perfil só do robô) na tela de login da Ticketlog, na sua frente.
  2. Você entra (e-mail, senha e código, se pedir) e aperta "Já loguei" na janelinha do robô.
     Sem resposta em 10 minutos, ele desiste sem mexer em nada.
  3. Ele abre "Pesquisar Postos", marca o S-10, lê as 37 cidades dos nossos postos, aplica no snapshot do dia,
     confere se o resultado é razoável, roda os testes e publica no GitHub (o Vercel atualiza o site).
  4. Se alguma conferência falhar, ele NÃO publica: mostra o motivo e guarda a leitura em scripts/entrada/mapa.csv.

Opções: --sem-publicar (só prepara os arquivos), --usar-csv ARQ (pula o Chrome e usa uma leitura já salva).
"""
import argparse
import os
import subprocess
import sys
import time
import urllib.request
from datetime import date, datetime
from pathlib import Path

from atualizar_e_publicar import git, publicar
from comum import RAIZ
from importar_precos_mapa import imprimir, ler_linhas, processar

URL_HOME = "https://plataforma.ticketlog.com.br/home"
PORTA = 9333
PERFIL = Path(os.environ.get("USERPROFILE", str(Path.home()))) / "Documents" / "PainelPrecosRedeHG-chrome"
ARQ_JS = RAIZ / "scripts" / "mapa_extrair.js"
ARQ_CSV = RAIZ / "scripts" / "entrada" / "mapa.csv"
LOG = RAIZ / "scripts" / "atualizacao.log"
ESPERA_LOGIN_S = 10 * 60
MAX_DIAS = 30  # preço do mapa mais velho que isso é ignorado (o posto mantém o que tinha)

# conferências antes de publicar
MIN_LINHAS = 40
MIN_FRACAO_ATUALIZADA = 0.7
MAX_IMPLAUSIVEIS = 3


def log(msg: str) -> None:
    linha = f"[{datetime.now():%Y-%m-%d %H:%M:%S}] {msg}"
    print(linha, flush=True)
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a", encoding="utf8") as f:
        f.write(linha + "\n")


def conferir(rel: dict, n_linhas: int) -> list[str]:
    """Motivos para NÃO publicar (lista vazia = pode publicar)."""
    problemas = []
    if n_linhas < MIN_LINHAS:
        problemas.append(f"o mapa trouxe só {n_linhas} postos (esperado ao menos {MIN_LINHAS})")
    total_tabela = len(rel["atualizados"]) + len(rel["velhos"]) + len(rel["sem_linha"])
    if total_tabela and len(rel["atualizados"]) < MIN_FRACAO_ATUALIZADA * total_tabela:
        problemas.append(f"só {len(rel['atualizados'])} de {total_tabela} postos da tabela foram atualizados")
    if rel["implausiveis"] > MAX_IMPLAUSIVEIS:
        problemas.append(f"{rel['implausiveis']} preços fora do plausível (R$ 5 a R$ 11)")
    return problemas


def dialogo(titulo: str, texto: str, botoes: list[str], timeout_s: float | None = None) -> str | None:
    """Janelinha sempre por cima. Devolve o texto do botão clicado, ou None se esgotou o tempo."""
    import tkinter as tk

    resp: dict = {"v": None}
    root = tk.Tk()
    root.title(titulo)
    root.attributes("-topmost", True)
    tk.Label(root, text=texto, justify="left", padx=22, pady=18, wraplength=440).pack()
    barra = tk.Frame(root)
    barra.pack(pady=(0, 16))

    def clicar(b: str) -> None:
        resp["v"] = b
        root.destroy()

    for b in botoes:
        tk.Button(barra, text=b, width=14, command=lambda b=b: clicar(b)).pack(side="left", padx=6)
    root.protocol("WM_DELETE_WINDOW", lambda: clicar(botoes[-1]))
    if timeout_s:
        root.after(int(timeout_s * 1000), root.destroy)
    root.mainloop()
    return resp["v"]


def preparar_repo() -> None:
    """Falha cedo, antes de abrir o Chrome, se o repositório não estiver em condições de receber a publicação."""
    if git(RAIZ, "branch", "--show-current").stdout.strip() != "main":
        raise RuntimeError("a pasta do robô não está na branch main")
    if git(RAIZ, "status", "--porcelain", "--untracked-files=no").stdout.strip():
        raise RuntimeError("há alterações não commitadas em arquivos versionados na pasta do robô")
    r = git(RAIZ, "pull", "--ff-only", "origin", "main")
    if r.returncode:
        raise RuntimeError(f"não consegui atualizar da origem: {(r.stderr or r.stdout).strip()}")
    if not git(RAIZ, "config", "user.name").stdout.strip() or not git(RAIZ, "config", "user.email").stdout.strip():
        raise RuntimeError("git sem user.name/user.email nesta pasta")


def achar_chrome() -> str:
    for base in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), os.environ.get("LOCALAPPDATA")):
        if base:
            p = Path(base) / "Google" / "Chrome" / "Application" / "chrome.exe"
            if p.exists():
                return str(p)
    raise RuntimeError("não encontrei o Google Chrome neste computador")


def chrome_respondendo() -> bool:
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{PORTA}/json/version", timeout=1)
        return True
    except OSError:
        return False


def abrir_chrome() -> subprocess.Popen | None:
    """Abre o Chrome do robô (perfil próprio, porta de controle local). Devolve o processo, ou None se já estava aberto."""
    if chrome_respondendo():
        return None
    PERFIL.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen([achar_chrome(), f"--remote-debugging-port={PORTA}", f"--user-data-dir={PERFIL}", "--no-first-run", "--no-default-browser-check", URL_HOME])
    for _ in range(60):
        if chrome_respondendo():
            return proc
        time.sleep(0.5)
    proc.terminate()
    raise RuntimeError("o Chrome do robô não respondeu")


def escolher_combustiveis(mapa) -> None:
    """Deixa marcados só Diesel e Diesel S-10 Comum (o mapa aceita até 3) e confirma."""
    import re

    mapa.get_by_text(re.compile(r"selecionar combust", re.I)).first.click()
    itens = mapa.locator(".lista-tipo-combustivel .geom-itemTipoListaGrupo-filtros-combustiveis")
    itens.first.wait_for(state="visible", timeout=15000)
    quero = {"Diesel", "Diesel S-10 Comum"}
    estados = [(itens.nth(i).locator(".geom-texto-tipo").inner_text().strip(), itens.nth(i).locator("input").is_checked()) for i in range(itens.count())]
    for i, (nome, marcado) in enumerate(estados):  # primeiro desmarca, por causa do limite de 3
        if marcado and nome not in quero:
            itens.nth(i).locator(".geom-checkTipo label").click()
    for i, (nome, marcado) in enumerate(estados):
        if not marcado and nome in quero:
            itens.nth(i).locator(".geom-checkTipo label").click()
    mapa.locator("#divBotaoSelecionarCombustiveis").click()
    time.sleep(2)


def registrar_falha(ctx) -> None:
    """Guarda o endereço e uma captura de cada aba aberta, para entender onde o robô parou."""
    for i, pg in enumerate(ctx.pages):
        try:
            caminho = RAIZ / "scripts" / "entrada" / f"falha-{i}.png"
            caminho.parent.mkdir(parents=True, exist_ok=True)
            pg.screenshot(path=str(caminho))
            log(f"Aba {i} na hora da falha: {pg.url.split('?')[0]} (captura em scripts/entrada/{caminho.name})")
        except Exception as e:  # o diagnóstico nunca pode esconder o erro original
            log(f"Não consegui capturar a aba {i}: {e}")


def ler_mapa() -> tuple[str, subprocess.Popen | None]:
    """Cuida do Chrome, do login e da leitura. Devolve o texto lido e o processo do Chrome (para fechar depois)."""
    from playwright.sync_api import sync_playwright

    proc = abrir_chrome()
    try:
        log("Chrome aberto na tela de login da Ticketlog.")
        escolha = dialogo(
            "Atualizar preços",
            "Faça o login da Ticketlog na janela do Chrome que abriu (e-mail, senha e código, se pedir).\n\nQuando estiver na tela inicial do Sou Log+, clique em \"Já loguei\".",
            ["Já loguei", "Cancelar"],
            ESPERA_LOGIN_S,
        )
        if escolha != "Já loguei":
            raise RuntimeError("login não confirmado (cancelado ou sem resposta em 10 minutos); nada foi alterado")

        with sync_playwright() as pw:
            browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{PORTA}")
            ctx = browser.contexts[0]
            try:
                sou = next((p for p in ctx.pages if "plataforma.ticketlog" in p.url or "edenred" in p.url), ctx.pages[0])
                sou.bring_to_front()
                log(f"Aba do login: {sou.url.split('?')[0]}")
                # logo após o login a Ticketlog passa uns 30 s numa tela de carregamento: não navegar antes de ela terminar
                sou.wait_for_url(lambda u: "plataforma.ticketlog.com.br" in u and "login-callback" not in u, timeout=150000)
                log(f"Login concluído; página: {sou.url.split('?')[0]}")
                if "/home" not in sou.url:
                    sou.goto(URL_HOME)
                # o cartão é um bloco clicável (para o navegador não é "link"), então se procura pelo texto
                link = sou.get_by_text("Pesquisar Postos", exact=True).first
                link.wait_for(state="visible", timeout=90000)
                log("Abrindo o mapa.")
                with ctx.expect_page(timeout=30000) as nova:
                    link.click()
                mapa = nova.value
                mapa.wait_for_function("typeof clickBuscarBairro === 'function' && !!document.querySelector('#ufBairro')", timeout=60000)
                mapa.wait_for_function("document.body.innerText.includes('REDE HG TRANSPORTADORA')", timeout=20000)
                mapa.wait_for_function("typeof map !== 'undefined' && !!map.getBounds && !!map.getBounds()", timeout=60000)  # mapa do Google pronto
                mapa.get_by_text("Bairro", exact=True).locator("visible=true").first.click(timeout=15000)  # abre o painel de busca por bairro, como a pessoa faz
                time.sleep(2)
                mapa.evaluate("() => { $('#ufBairro').val('MG'); $('#cidadeBairro').val('GOVERNADOR VALADARES'); $('#geom-bairro').val(''); }")
                try:
                    mapa.get_by_text("Buscar", exact=True).locator("visible=true").first.click(timeout=5000)
                except Exception:
                    mapa.evaluate("() => clickBuscarBairro()")
                try:
                    mapa.wait_for_selector("#geom-scrolLista li", timeout=30000)
                except Exception:
                    log("Painel visível: " + mapa.evaluate("() => [...document.querySelectorAll('button,input,select,a')].filter(e=>e.offsetParent).map(e=>(e.id||e.className||e.tagName)+'|'+(e.innerText||e.value||'').slice(0,20)).slice(0,60).join(' ; ')"))
                    raise
                escolher_combustiveis(mapa)
                log("S-10 marcado; lendo as cidades (leva uns 6 minutos)...")
                js = "\n".join(l for l in ARQ_JS.read_text(encoding="utf8").splitlines() if not l.lstrip().startswith("//")).strip().rstrip(";")
                texto = mapa.evaluate(js)
            except Exception:
                registrar_falha(ctx)
                raise
            browser.close()
        return texto or "", proc
    except Exception:
        if proc:
            proc.terminate()
        raise


def executar(args) -> str:
    """Faz o trabalho e devolve o resumo para mostrar ao usuário."""
    hoje = date.today().isoformat()
    proc = None
    if not args.sem_publicar:
        preparar_repo()  # falha cedo, antes de abrir o Chrome
    if args.usar_csv:
        texto = Path(args.usar_csv).read_text(encoding="utf8")
    else:
        texto, proc = ler_mapa()
        ARQ_CSV.parent.mkdir(parents=True, exist_ok=True)
        ARQ_CSV.write_text(texto, encoding="utf8")
    try:
        linhas = ler_linhas(texto)
        log(f"Leitura concluída: {len(linhas)} postos.")
        rel = processar(linhas, hoje, MAX_DIAS, gravar=False)
        imprimir(rel, hoje)
        problemas = conferir(rel, len(linhas))
        if problemas:
            raise RuntimeError("não publiquei, conferência falhou: " + "; ".join(problemas) + ". A leitura ficou em scripts/entrada/mapa.csv")
        testes = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", str(RAIZ / "scripts"), "-p", "test_*.py"], cwd=RAIZ, capture_output=True, text=True, encoding="utf8", errors="replace")
        if testes.returncode:
            raise RuntimeError("não publiquei, os testes dos scripts falharam: " + (testes.stderr or testes.stdout).strip().splitlines()[-1])
        processar(linhas, hoje, MAX_DIAS, gravar=True)
        resumo = f"{len(rel['atualizados'])} preços de S-10 lidos do mapa ({len(rel['mudaram'])} diferentes do que o site tinha)."
        if args.sem_publicar:
            return resumo + " Arquivos preparados, sem publicar (--sem-publicar)."
        publicou, detalhe = publicar(RAIZ, "main", f"Preços de {hoje} (leitura do mapa Ticketlog)")
        if not publicou and detalhe != "nada a publicar":
            raise RuntimeError(f"preparei os arquivos mas a publicação falhou: {detalhe}")
        return resumo + (" Publicado no GitHub; o site atualiza em instantes." if publicou else " Nada mudou desde a última leitura.")
    finally:
        if proc:
            proc.terminate()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sem-publicar", action="store_true")
    ap.add_argument("--usar-csv", help="pula o Chrome e usa uma leitura já salva")
    args = ap.parse_args()
    try:
        resumo = executar(args)
    except Exception as e:  # mostra o motivo ao usuário em vez de morrer calado
        log(f"FALHOU: {e}")
        dialogo("Atualizar preços", f"Não deu certo: {e}", ["OK"])
        return 1
    log(resumo)
    dialogo("Atualizar preços", resumo, ["OK"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
