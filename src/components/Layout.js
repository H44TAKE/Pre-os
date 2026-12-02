import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Moon, Sun } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useEstadoDados } from "../lib/data";
import { fmtDateLong } from "../lib/format";
import { useTema } from "../lib/tema";
import { useParams2 } from "../hooks/useParam";
import { PostoDrawer } from "./PostoDrawer";
import { usePostoPorId } from "../lib/data";
function Drawer() {
    const { get, set } = useParams2();
    const id = get("posto");
    const posto = usePostoPorId(id);
    return _jsx(PostoDrawer, { posto: posto, onClose: () => set({ posto: null }) });
}
export function Layout() {
    const estado = useEstadoDados();
    const { tema, alternar } = useTema();
    return (_jsxs("div", { className: "app", children: [_jsx("header", { className: "topbar", children: _jsxs("div", { className: "topbar-in", children: [_jsxs(NavLink, { to: "/", className: "marca", "aria-label": "Painel de Pre\u00E7os, p\u00E1gina inicial", children: [_jsx("span", { className: "marca-logo", children: _jsx("img", { src: "/brand/gota.png", alt: "", width: "28", height: "28" }) }), _jsxs("span", { className: "marca-texto", children: [_jsx("strong", { children: "Painel de Pre\u00E7os" }), _jsx("span", { children: "Diesel S-500 \u00B7 S-10" })] })] }), _jsxs("nav", { className: "nav", "aria-label": "Se\u00E7\u00F5es", children: [_jsx(NavLink, { to: "/", end: true, children: "Pre\u00E7os atuais" }), _jsx(NavLink, { to: "/historico", children: "Hist\u00F3rico" }), _jsx(NavLink, { to: "/comparar", children: "Comparar postos" })] }), _jsxs("div", { className: "topbar-meta", children: [estado.status === "ok" && (_jsxs("span", { className: "atualizado", children: [_jsx("span", { className: "atualizado-ponto", "aria-hidden": "true" }), "Pre\u00E7os de ", _jsx("strong", { className: "num", children: fmtDateLong(estado.dataset.atual.atualizadoEm) }), estado.dataset.atual.ticketlogEm && (_jsxs(_Fragment, { children: [" ", "\u00B7 Mapa Ticketlog ", _jsx("strong", { className: "num", children: fmtDateLong(estado.dataset.atual.ticketlogEm) })] }))] })), _jsx("button", { type: "button", className: "btn-icone btn-tema", onClick: alternar, "aria-label": tema === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro", children: tema === "dark" ? _jsx(Sun, { size: 18, "aria-hidden": "true" }) : _jsx(Moon, { size: 18, "aria-hidden": "true" }) })] })] }) }), _jsxs("main", { className: "main", children: [estado.status === "carregando" && (_jsxs("div", { className: "carregando", role: "status", "aria-live": "polite", children: [_jsx("div", { className: "skel skel-linha" }), _jsx("div", { className: "skel skel-bloco" }), _jsx("div", { className: "skel skel-bloco" }), _jsx("span", { className: "visually-hidden", children: "Carregando dados\u2026" })] })), estado.status === "erro" && (_jsxs("div", { className: "erro", role: "alert", children: [_jsx("h1", { children: "N\u00E3o foi poss\u00EDvel carregar os dados" }), _jsx("p", { children: estado.mensagem }), _jsx("button", { type: "button", className: "btn", onClick: () => window.location.reload(), children: "Tentar novamente" })] })), estado.status === "ok" && (_jsxs(_Fragment, { children: [_jsx(Outlet, {}), _jsx(Drawer, {})] }))] }), _jsx("footer", { className: "rodape", children: "Pre\u00E7os e abastecimentos atualizados periodicamente a partir dos relat\u00F3rios da frota \u00B7 Rede HG Transportadora" })] }));
}
