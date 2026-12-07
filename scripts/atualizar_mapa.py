"""Robô do S-10 pelo mapa da Ticketlog: você faz só o login, ele faz o resto e publica.

Uso (normalmente pelo atalho "Atualizar preços" da área de trabalho):
    python scripts/atualizar_mapa.py

O que acontece:
  1. Abre um Chrome (perfil só do robô) na Ticketlog, na sua frente, e uma janelinha que mostra o andamento.
  2. Se a Ticketlog pedir login, você entra (e-mail, senha e código, se pedir). O robô percebe sozinho quando
     você termina; se o login da última vez ainda vale, nem pede. Sem login em 10 minutos, desiste sem mexer em nada.
  3. Ele abre "Pesquisar Postos", lê as 37 cidades dos nossos postos (uns 6 minutos), fica só com as linhas dos
     nossos postos, aplica no snapshot do dia, confere se o resultado é razoável, roda os testes e publica no
     GitHub (o Vercel atualiza o site).
  4. Se alguma conferência falhar, ele NÃO publica: mostra o motivo e guarda a leitura em scripts/entrada/mapa.csv.
"Cancelar" na janelinha interrompe sem mexer em nada (até a hora de publicar, quando o botão é desligado).

Opções: --sem-publicar (só prepara os arquivos), --usar-csv ARQ (pula o Chrome e usa uma leitura já salva).
"""
import argparse
import json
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
PLATAFORMA = "https://plataforma.ticketlog.com.br/"
PORTA = 9333
CDP = f"http://127.0.0.1:{PORTA}"
PERFIL = Path(os.environ.get("USERPROFILE", str(Path.home()))) / "Documents" / "PainelPrecosRedeHG-chrome"
ARQ_JS = RAIZ / "scripts" / "mapa_extrair.js"
ARQ_CSV = RAIZ / "scripts" / "entrada" / "mapa.csv"
LOG = RAIZ / "scripts" / "atualizacao.log"
ESPERA_LOGIN_S = 10 * 60
ESPERA_LEITURA_S = 20 * 60
# Sem limite de idade: o preço do mapa entra com a data dele (a Tabela S-10 do site deixa de fora os de mais de 30 dias).
MAX_DIAS = None

# conferências antes de publicar
MIN_LINHAS = 40
MIN_FRACAO_ATUALIZADA = 0.7
MAX_IMPLAUSIVEIS = 3

TEXTO_LOGIN = (
    "Se a Ticketlog pedir login, entre na janela do Chrome que abriu (e-mail, senha e código, se pedir).\n\n"
    "O robô continua sozinho quando você terminar. Daí é só esperar: ele lê os preços (uns 6 minutos), "
    "confere e publica."
)


class Cancelado(Exception):
    pass


def log(msg: str) -> None:
    linha = f"[{datetime.now():%Y-%m-%d %H:%M:%S}] {msg}"
    print(linha, flush=True)
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a", encoding="utf8") as f:
        f.write(linha + "\n")


def conferir(rel: dict) -> list[str]:
    """Motivos para NÃO publicar (lista vazia = pode publicar)."""
    problemas = []
    if rel["lidos"] < MIN_LINHAS:
        problemas.append(f"o mapa trouxe só {rel['lidos']} dos nossos postos (esperado ao menos {MIN_LINHAS})")
    total_tabela = len(rel["atualizados"]) + len(rel["velhos"]) + len(rel["sem_linha"])
    if total_tabela and len(rel["atualizados"]) < MIN_FRACAO_ATUALIZADA * total_tabela:
        problemas.append(f"só {len(rel['atualizados'])} de {total_tabela} postos da tabela foram atualizados")
    if rel["implausiveis"] > MAX_IMPLAUSIVEIS:
        problemas.append(f"{rel['implausiveis']} preços fora do plausível (R$ 5 a R$ 11)")
    return problemas


def dialogo(titulo: str, texto: str, botoes: list[str]) -> str | None:
    """Janelinha sempre por cima, que espera um clique. Devolve o texto do botão clicado."""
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
    root.mainloop()
    return resp["v"]


class Janela:
    """Janelinha de andamento no canto da tela, sempre por cima, com "Cancelar".

    Não usa mainloop: o robô chama atualizar()/esperar() enquanto trabalha, e é aí que um clique em "Cancelar"
    vira a exceção Cancelado.
    """

    def __init__(self, texto: str):
        import tkinter as tk

        self._cancelou = False
        self._fechada = False
        self.root = tk.Tk()
        self.root.title("Atualizar preços")
        self.root.attributes("-topmost", True)
        self.var = tk.StringVar(value=texto)
        tk.Label(self.root, textvariable=self.var, justify="left", padx=20, pady=16, wraplength=380).pack()
        self.botao = tk.Button(self.root, text="Cancelar", width=14, command=self._cancelar)
        self.botao.pack(pady=(0, 14))
        self.root.protocol("WM_DELETE_WINDOW", self._cancelar)
        self.root.update_idletasks()
        # no canto de baixo, à direita, para não cobrir a tela de login
        x = self.root.winfo_screenwidth() - self.root.winfo_reqwidth() - 30
        y = self.root.winfo_screenheight() - self.root.winfo_reqheight() - 90
        self.root.geometry(f"+{max(x, 0)}+{max(y, 0)}")
        self.atualizar()

    def _cancelar(self) -> None:
        if str(self.botao["state"]) != "disabled":
            self._cancelou = True

    def atualizar(self) -> None:
        """Redesenha e atende os cliques; se a pessoa cancelou, levanta Cancelado."""
        if self._fechada:
            return
        self.root.update()
        if self._cancelou:
            raise Cancelado("cancelado por você; nada foi alterado")

    def mostrar(self, texto: str) -> None:
        if not self._fechada:
            self.var.set(texto)
        self.atualizar()

    def esperar(self, segundos: float) -> None:
        fim = time.monotonic() + segundos
        while time.monotonic() < fim:
            self.atualizar()
            time.sleep(0.1)

    def travar(self, texto: str) -> None:
        """Daqui em diante não dá mais para cancelar (o robô vai gravar e publicar)."""
        self.atualizar()
        self.botao.config(state="disabled")
        self.mostrar(texto)

    def fechar(self) -> None:
        if not self._fechada:
            self._fechada = True
            try:
                self.root.destroy()
            except Exception:
                pass


def preparar_repo() -> None:
    """Falha cedo, antes de abrir o Chrome, se o repositório não estiver em condições de receber a publicação."""
    if git(RAIZ, "branch", "--show-current").stdout.strip() != "main":
        raise RuntimeError("a pasta do robô não está na branch main")
    if git(RAIZ, "status", "--porcelain", "--untracked-files=no").stdout.strip():
        raise RuntimeError("há alterações não commitadas em arquivos versionados na pasta do robô")
    r = git(RAIZ, "pull", "--ff-only", "origin", "main")
    if r.returncode:
        raise RuntimeError(f"não consegui atualizar da origem: {(r.stderr or r.stdout).strip()}")


def achar_chrome() -> str:
    for base in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), os.environ.get("LOCALAPPDATA")):
        if base:
            p = Path(base) / "Google" / "Chrome" / "Application" / "chrome.exe"
            if p.exists():
                return str(p)
    raise RuntimeError("não encontrei o Google Chrome neste computador")


def chrome_respondendo() -> bool:
    try:
        urllib.request.urlopen(f"{CDP}/json/version", timeout=1)
        return True
    except OSError:
        return False


def abrir_chrome() -> subprocess.Popen | None:
    """Abre o Chrome do robô (perfil próprio, porta de controle local). Devolve o processo, ou None se já estava aberto."""
    if chrome_respondendo():  # sobrou aberto de outra vez: só abre uma aba nova na Ticketlog
        try:
            urllib.request.urlopen(urllib.request.Request(f"{CDP}/json/new?{URL_HOME}", method="PUT"), timeout=5)
        except OSError:
            pass
        return None
    PERFIL.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen([achar_chrome(), f"--remote-debugging-port={PORTA}", f"--user-data-dir={PERFIL}", "--no-first-run", "--no-default-browser-check", URL_HOME])
    for _ in range(60):
        if chrome_respondendo():
            return proc
        time.sleep(0.5)
    proc.terminate()
    raise RuntimeError("o Chrome do robô não respondeu")


def enderecos_das_abas() -> list[str]:
    """Endereços das abas do Chrome do robô, lidos pela porta de controle, sem se conectar às páginas."""
    with urllib.request.urlopen(f"{CDP}/json/list", timeout=2) as r:
        return [a.get("url", "") for a in json.load(r) if a.get("type") == "page"]


def na_plataforma(urls: list[str]) -> bool:
    """Alguma aba já dentro do Sou Log+ (fora das telas de login)."""
    return any(u.startswith(PLATAFORMA) and "login" not in u.lower() for u in urls)


def esperar_login(pw, janela: Janela):
    """Espera a pessoa entrar no Sou Log+ e devolve (browser, aba da tela inicial com "Pesquisar Postos").

    Enquanto a pessoa faz o login, o robô só olha os endereços das abas: ele se conecta ao Chrome só depois
    que uma aba fica alguns segundos dentro do Sou Log+.
    """
    fim = time.monotonic() + ESPERA_LOGIN_S
    while True:
        seguidos = 0
        while seguidos < 4:
            if time.monotonic() > fim:
                raise RuntimeError("o login não foi feito em 10 minutos; nada foi alterado")
            try:
                seguidos = seguidos + 1 if na_plataforma(enderecos_das_abas()) else 0
            except OSError:
                raise RuntimeError("o Chrome do robô foi fechado; nada foi alterado") from None
            janela.esperar(1)

        browser = pw.chromium.connect_over_cdp(CDP)
        ctx = browser.contexts[0]
        sou = next((p for p in ctx.pages if p.url.startswith(PLATAFORMA) and "login" not in p.url.lower()), None)
        if sou is not None:
            log(f"Dentro do Sou Log+: {sou.url.split('?')[0]}")
            janela.mostrar("Login feito. Abrindo o mapa de postos...")
            sou.bring_to_front()
            if "/home" not in sou.url:
                sou.goto(URL_HOME)
            botao = sou.get_by_text("Pesquisar Postos", exact=True).first
            limite = min(fim, time.monotonic() + 150)
            while time.monotonic() < limite:
                try:
                    if botao.is_visible():
                        return browser, sou
                    if not sou.url.startswith(PLATAFORMA):
                        break  # a Ticketlog mandou para o login: solta o Chrome e espera de novo
                    sou.wait_for_timeout(500)
                except Exception:
                    time.sleep(0.5)  # página carregando
                janela.atualizar()
            else:
                browser.close()
                raise RuntimeError("entrei no Sou Log+, mas não achei \"Pesquisar Postos\" na tela inicial")
        browser.close()  # só desconecta; o Chrome continua aberto para a pessoa terminar o login
        janela.mostrar(TEXTO_LOGIN)


def aguardar(janela: Janela, pagina, condicao_js: str, timeout_s: float, oque: str) -> None:
    """Espera uma condição (JavaScript) ficar verdadeira na página, mantendo a janelinha viva."""
    fim = time.monotonic() + timeout_s
    while True:
        try:
            if pagina.evaluate(condicao_js):
                return
        except Exception:
            pass  # página carregando
        if time.monotonic() > fim:
            raise RuntimeError(f"cansei de esperar {oque} ({int(timeout_s)} s)")
        pagina.wait_for_timeout(500)
        janela.atualizar()


def clicar_bairro(mapa, janela: Janela, tentativas: int = 2) -> None:
    """Abre o painel de busca por bairro.

    Às vezes o botão aparece mas o Playwright não o considera "parado" a tempo (janela coberta, mapa ainda
    carregando). Aí o robô traz a aba para a frente, tenta de novo e, por último, dispara o clique direto no botão.
    """
    botao = mapa.get_by_text("Bairro", exact=True).locator("visible=true").first
    for n in range(1, tentativas + 1):
        try:
            mapa.bring_to_front()
            botao.click(timeout=15000)
            return
        except Exception:
            log(f'  O clique em "Bairro" não foi (tentativa {n} de {tentativas}).')
            janela.esperar(3)
    log('  Clicando em "Bairro" direto na página.')
    botao.dispatch_event("click", timeout=15000)


def abrir_mapa(ctx, sou, janela: Janela):
    """Clica em "Pesquisar Postos", espera o mapa ficar pronto e faz uma busca, como a pessoa faria à mão."""
    log("Abrindo o mapa.")
    with ctx.expect_page(timeout=45000) as nova:
        sou.get_by_text("Pesquisar Postos", exact=True).first.click(timeout=15000)
    mapa = nova.value
    aguardar(janela, mapa, "() => typeof clickBuscarBairro === 'function' && !!document.querySelector('#ufBairro')", 90, "o mapa abrir")
    aguardar(janela, mapa, "() => document.body.innerText.includes('REDE HG TRANSPORTADORA')", 30, "o mapa mostrar a REDE HG")
    aguardar(janela, mapa, "() => typeof map !== 'undefined' && !!map.getBounds && !!map.getBounds()", 90, "o mapa do Google carregar")
    clicar_bairro(mapa, janela)
    janela.esperar(2)
    mapa.evaluate("() => { $('#ufBairro').val('MG'); $('#cidadeBairro').val('GOVERNADOR VALADARES'); $('#geom-bairro').val(''); }")
    try:
        mapa.get_by_text("Buscar", exact=True).locator("visible=true").first.click(timeout=5000)
    except Exception:
        mapa.evaluate("() => clickBuscarBairro()")
    aguardar(janela, mapa, "() => document.querySelectorAll('#geom-scrolLista li').length > 0", 45, "a primeira lista de postos")
    return mapa


def ler_cidades(mapa, janela: Janela) -> str:
    """Roda scripts/mapa_extrair.js no mapa sem travar a janelinha e devolve o texto lido."""
    andamento = {"cidades": "0/37"}

    def no_console(msg) -> None:
        texto = msg.text
        if "cidades..." in texto:
            andamento["cidades"] = texto.split(" ")[0]
        elif texto.startswith(("Falhou em", "Lista incompleta", "Esta não é a página", "O mapa não está logado", "Copiado:")):
            log("  mapa: " + texto)

    mapa.on("console", no_console)
    js = "\n".join(l for l in ARQ_JS.read_text(encoding="utf8").splitlines() if not l.lstrip().startswith("//")).strip().rstrip(";")
    mapa.evaluate(
        "() => { window.__leituraHG = { texto: null, erro: null };"
        f" Promise.resolve({js}).then((t) => {{ window.__leituraHG.texto = t || ''; }}, (e) => {{ window.__leituraHG.erro = String(e); }}); }}"
    )
    log("Lendo as cidades (leva uns 6 minutos)...")
    fim = time.monotonic() + ESPERA_LEITURA_S
    while True:
        janela.mostrar(f"Lendo os preços no mapa: {andamento['cidades']} cidades.\nLeva uns 6 minutos. Não feche o Chrome.")
        estado = mapa.evaluate("() => window.__leituraHG")
        if not estado:
            raise RuntimeError("o mapa recarregou no meio da leitura")
        if estado.get("erro"):
            raise RuntimeError(f"a leitura do mapa falhou: {estado['erro']}")
        if estado.get("texto") is not None:
            return estado["texto"]
        if time.monotonic() > fim:
            raise RuntimeError("a leitura do mapa passou de 20 minutos")
        mapa.wait_for_timeout(1000)


def registrar_falha(ctx) -> None:
    """Guarda o endereço e uma captura de cada aba aberta, para entender onde o robô parou."""
    for i, pg in enumerate(ctx.pages):
        try:
            caminho = RAIZ / "scripts" / "entrada" / f"falha-{i}.png"
            caminho.parent.mkdir(parents=True, exist_ok=True)
            pg.screenshot(path=str(caminho), timeout=10000)
            log(f"Aba {i} na hora da falha: {pg.url.split('?')[0]} (captura em scripts/entrada/{caminho.name})")
        except Exception as e:  # o diagnóstico nunca pode esconder o erro original
            log(f"Não consegui capturar a aba {i}: {str(e).splitlines()[0]}")


def ler_mapa(janela: Janela) -> str:
    """Cuida do Chrome, do login e da leitura. Devolve o texto lido do mapa."""
    from playwright.sync_api import sync_playwright

    proc = abrir_chrome()
    log("Chrome do robô aberto na Ticketlog.")
    janela.mostrar(TEXTO_LOGIN)
    try:
        with sync_playwright() as pw:
            browser = None
            try:
                browser, sou = esperar_login(pw, janela)
                ctx = browser.contexts[0]
                try:
                    return ler_cidades(abrir_mapa(ctx, sou, janela), janela)
                except Cancelado:
                    raise
                except Exception:
                    registrar_falha(ctx)
                    raise
            finally:
                if proc:  # fecha como quem clica no X, para o Chrome guardar o login para a próxima vez
                    try:
                        (browser or pw.chromium.connect_over_cdp(CDP, timeout=5000)).new_browser_cdp_session().send("Browser.close")
                    except Exception:
                        pass
    finally:
        if proc:
            try:
                proc.wait(timeout=20)
            except subprocess.TimeoutExpired:
                proc.terminate()


def executar(args, janela: Janela) -> str:
    """Faz o trabalho e devolve o resumo para mostrar ao usuário."""
    hoje = date.today().isoformat()
    if not args.sem_publicar:
        janela.mostrar("Atualizando a pasta do robô...")
        preparar_repo()  # falha cedo, antes de abrir o Chrome
    if args.usar_csv:
        texto = Path(args.usar_csv).read_text(encoding="utf8")
    else:
        texto = ler_mapa(janela)
        ARQ_CSV.parent.mkdir(parents=True, exist_ok=True)
        ARQ_CSV.write_text(texto, encoding="utf8")
    linhas = ler_linhas(texto)
    log(f"Leitura concluída: {len(linhas)} linhas no mapa.")
    rel = processar(linhas, hoje, MAX_DIAS, gravar=False)
    imprimir(rel, hoje)
    problemas = conferir(rel)
    if problemas:
        raise RuntimeError("não publiquei, conferência falhou: " + "; ".join(problemas) + ". A leitura ficou em scripts/entrada/mapa.csv")
    janela.travar("Preços lidos. Conferindo e publicando...")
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


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sem-publicar", action="store_true")
    ap.add_argument("--usar-csv", help="pula o Chrome e usa uma leitura já salva")
    args = ap.parse_args()
    janela = None
    try:
        janela = Janela("Preparando...")
        resumo = executar(args, janela)
    except Cancelado:
        log("Cancelado por você; nada foi alterado.")
        if janela:
            janela.fechar()
        dialogo("Atualizar preços", "Cancelado. Nada foi alterado.", ["OK"])
        return 1
    except Exception as e:  # mostra o motivo ao usuário em vez de morrer calado
        log(f"FALHOU: {e}")
        if janela:
            janela.fechar()
        dialogo("Atualizar preços", f"Não deu certo: {e}", ["OK"])
        return 1
    log(resumo)
    janela.fechar()
    dialogo("Atualizar preços", resumo, ["OK"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
