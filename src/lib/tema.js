import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useCallback, useContext, useState } from "react";
import { aplicarTema, lerTema } from "./storage";
const Ctx = createContext({ tema: "light", alternar: () => { } });
export function TemaProvider({ children }) {
    const [tema, setTema] = useState(lerTema);
    const alternar = useCallback(() => {
        setTema((t) => {
            const next = t === "light" ? "dark" : "light";
            aplicarTema(next);
            return next;
        });
    }, []);
    return _jsx(Ctx.Provider, { value: { tema, alternar }, children: children });
}
export function useTema() {
    return useContext(Ctx);
}
