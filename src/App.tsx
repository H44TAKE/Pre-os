import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { PrecosPage } from "./pages/PrecosPage";
import { HistoricoPage } from "./pages/HistoricoPage";
import { CompararPage } from "./pages/CompararPage";
import { TabelaPage } from "./pages/TabelaPage";
import { TemaProvider } from "./lib/tema";
import { useRecarregarComVersaoNova } from "./lib/versao";

export function App() {
  useRecarregarComVersaoNova();
  return (
    <TemaProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<PrecosPage />} />
          <Route path="historico" element={<HistoricoPage />} />
          <Route path="comparar" element={<CompararPage />} />
          <Route path="tabela" element={<TabelaPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </TemaProvider>
  );
}
