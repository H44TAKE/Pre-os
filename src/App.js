import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { PrecosPage } from "./pages/PrecosPage";
import { HistoricoPage } from "./pages/HistoricoPage";
import { CompararPage } from "./pages/CompararPage";
import { TemaProvider } from "./lib/tema";
import { useRecarregarComVersaoNova } from "./lib/versao";
export function App() {
    useRecarregarComVersaoNova();
    return (_jsx(TemaProvider, { children: _jsx(Routes, { children: _jsxs(Route, { element: _jsx(Layout, {}), children: [_jsx(Route, { index: true, element: _jsx(PrecosPage, {}) }), _jsx(Route, { path: "historico", element: _jsx(HistoricoPage, {}) }), _jsx(Route, { path: "comparar", element: _jsx(CompararPage, {}) }), _jsx(Route, { path: "*", element: _jsx(Navigate, { to: "/", replace: true }) })] }) }) }));
}
