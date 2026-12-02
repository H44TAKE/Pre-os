import { useEffect } from "react";
import { INTERVALO_ATUALIZACAO_MS } from "./data";
/** Arquivos do build (com hash no nome, em /assets/) citados num HTML. Muda sempre que sai uma versão nova do site. */
export function assinaturaDosAssets(html) {
    const achados = [...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map((m) => m[1]);
    return [...new Set(achados)].sort().join("|");
}
/** Só considera "versão nova" quando as duas assinaturas existem (em desenvolvimento não há /assets/) e são diferentes. */
export function versaoMudou(atual, nova) {
    return atual !== "" && nova !== "" && atual !== nova;
}
function assinaturaDestaPagina() {
    const urls = [...document.querySelectorAll("script[src], link[rel=stylesheet][href]")].map((e) => e.getAttribute("src") ?? e.getAttribute("href") ?? "");
    return [...new Set(urls.filter((u) => u.startsWith("/assets/")))].sort().join("|");
}
/** Não recarrega no meio de uma digitação ou seleção do usuário. */
function usuarioEstaEditando() {
    const el = document.activeElement;
    return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}
/**
 * Quando é publicada uma versão nova do site, as abas já abertas recarregam sozinhas
 * (filtros, produto, período e posto aberto vivem na URL, então voltam do jeito que estavam).
 */
export function useRecarregarComVersaoNova() {
    useEffect(() => {
        const minha = assinaturaDestaPagina();
        if (!minha)
            return; // em desenvolvimento não há o que comparar
        const conferir = async () => {
            if (document.visibilityState !== "visible" || usuarioEstaEditando())
                return;
            try {
                const res = await fetch("/index.html", { cache: "no-cache" });
                if (res.ok && versaoMudou(minha, assinaturaDosAssets(await res.text())))
                    window.location.reload();
            }
            catch {
                /* sem rede: tenta de novo no próximo ciclo */
            }
        };
        const aoConferir = () => void conferir();
        const timer = window.setInterval(aoConferir, INTERVALO_ATUALIZACAO_MS);
        document.addEventListener("visibilitychange", aoConferir);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener("visibilitychange", aoConferir);
        };
    }, []);
}
