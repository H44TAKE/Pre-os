// Lê, no mapa "Onde comprar" da Ticketlog, o preço do Diesel S-10 dos postos das cidades onde temos postos.
//
// Como usar (leva uns 3 a 5 minutos, com você logado na Ticketlog):
//   1. No Sou Log+ (plataforma.ticketlog.com.br), clique em "Pesquisar Postos". O mapa abre numa aba nova; o
//      endereço dele precisa ter "appOrigem=sou-log-plus" e o topo mostra "REDE HG TRANSPORTADORA".
//   2. No mapa, clique em "Bairro", escolha qualquer estado/cidade e "Buscar". Depois, em "Selecionar
//      combustíveis", marque "Diesel S-10 Comum" (no máximo 3 por vez) e confirme em "Selecionar".
//   3. Aperte F12, vá em "Console", cole este arquivo inteiro e aperte Enter. Ele percorre as cidades, uma por vez.
//   4. Quando aparecer "Copiado: N postos", abra um arquivo novo, cole (Ctrl+V) e salve como
//      scripts/entrada/mapa.csv. Depois: python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv
//
// Só lê a lista que o próprio mapa mostra, uma cidade por vez e com pausa entre elas. Não altera nada.
// Se entrar um posto de cidade nova, acrescente "UF","CIDADE" (maiúsculas, sem acento) na lista abaixo.
(async () => {
  const CIDADES = [["AL","SAO SEBASTIAO"],["BA","ANTONIO CARDOSO"],["BA","BREJOES"],["BA","CANDIDO SALES"],["BA","CANUDOS"],["BA","CARAVELAS"],["BA","CATOLANDIA"],["BA","EUCLIDES DA CUNHA"],["BA","EUNAPOLIS"],["BA","ITABUNA"],["BA","ITATIM"],["BA","JAGUAQUARA"],["BA","LAJE"],["BA","PLANALTO"],["BA","RAFAEL JAMBEIRO"],["BA","SALVADOR"],["BA","SAO GONCALO DOS CAMPOS"],["BA","VALENCA"],["BA","VITORIA DA CONQUISTA"],["ES","LINHARES"],["MG","ALEM PARAIBA"],["MG","CAMPOS ALTOS"],["MG","CAREACU"],["MG","CURVELO"],["MG","DELTA"],["MG","ENGENHEIRO CALDAS"],["MG","FREI INOCENCIO"],["MG","GOVERNADOR VALADARES"],["MG","ITAMBACURI"],["MG","ITAOBIM"],["MG","MONTE CARMELO"],["MG","MONTES CLAROS"],["MG","PERIQUITO"],["MG","SABARA"],["MG","SAO SEBASTIAO DA BELA VISTA"],["MG","TEOFILO OTONI"],["TO","TALISMA"]];
  const COD_S10 = 18; // código do "Diesel S-10 Comum" no mapa
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const contagem = () => { const m = document.body.innerText.match(/(\d+) comerciantes encontrados/); return m ? +m[1] : null; };
  const linhas = () => [...document.querySelectorAll("#geom-scrolLista li")];
  const rolavel = () => { let el = document.querySelector("#geom-scrolLista"); while (el && el.scrollHeight <= el.clientHeight + 2) el = el.parentElement; return el; };

  if (typeof clickBuscarBairro !== "function") { console.error("Esta não é a página do mapa 'Onde comprar'. Abra o mapa pelo Sou Log+ (Pesquisar Postos)."); return; }
  if (!document.body.innerText.includes("REDE HG TRANSPORTADORA")) { console.error("O mapa não está logado (falta 'REDE HG TRANSPORTADORA' no topo). Abra-o pelo Sou Log+."); return; }

  const saida = new Map();
  let feitas = 0;
  for (const [uf, cidade] of CIDADES) {
    try {
      let achou = 0;
      // às vezes o mapa devolve a lista sem preços; repete a busca da cidade até 3 vezes
      for (let tentativa = 0; tentativa < 3 && !achou; tentativa++) {
        $("#ufBairro").val(uf); $("#cidadeBairro").val(cidade); $("#geom-bairro").val("");
        const antes = linhas().map((l) => l.innerText).join("|");
        clickBuscarBairro();
        for (let t = 0; t < 40; t++) { await espera(500); const lis = linhas(); if ((lis.length > 0 && lis.map((l) => l.innerText).join("|") !== antes) || contagem() === 0) break; }
        const total = contagem(); let ultimo = -1, tent = 0;
        for (let t = 0; t < 30; t++) { const n = linhas().length; if (total !== null && n >= total) break; if (n === ultimo) { if (++tent >= 3) break; } else tent = 0; ultimo = n; const r = rolavel(); if (r) r.scrollTop = r.scrollHeight; await espera(700); }
        for (const li of linhas()) {
          const n = li.querySelector(".geo-lista-nome"); const e = li.querySelector(".geo-lista-end");
          const d = li.querySelector(".div_combustivel_" + COD_S10);
          const v = d && d.querySelector(".span-valor-preco-combustivel");
          if (!n || !v) continue; // posto sem preço de S-10 informado
          achou++;
          const dt = [...d.querySelectorAll(".span-dt-preco-combustivel")].map((s) => s.textContent);
          const nome = n.getAttribute("title") || n.textContent;
          const chave = [uf, cidade, nome, e ? e.textContent : ""].join("|");
          if (!saida.has(chave)) saida.set(chave, [uf + " " + cidade, nome, v.textContent, (dt[0] || "") + " " + (dt[1] || "")].join(";"));
        }
        if (!achou) await espera(2000);
      }
    } catch (err) { console.warn("Falhou em " + uf + " " + cidade + ": " + err.message); }
    feitas++;
    if (feitas % 5 === 0) console.log(`${feitas}/${CIDADES.length} cidades...`);
    await espera(2000);
  }
  const texto = [...saida.values()].join("\n");
  if (typeof copy === "function") copy(texto);
  console.log(`Copiado: ${saida.size} postos de ${feitas} cidades.`);
  return texto;
})();
