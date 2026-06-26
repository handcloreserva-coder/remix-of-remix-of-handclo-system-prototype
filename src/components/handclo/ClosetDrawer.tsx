import { useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIAS,
  CORES,
  ESTACOES,
  LIMITE_IMG,
  MARCADORES_SUGERIDOS,
  OCASIOES,
  lerArquivoComoDataURL,
  type Categoria,
  type Estacao,
  type Ocasiao,
  type Peca,
} from "@/lib/handcloStore";
import { CLOSET_SEED } from "@/lib/closetSeed";
import { useStore } from "./store-context";
import type { AppKey } from "./apps/registry";

type AbaTopo = "closet" | "espera" | "pasta";
type FiltroKey = "tipo" | "marca" | "hierarquia" | "chave" | "+usadas" | "-usadas";

const SEED_FLAG = "handclo.closet.seeded.v1";

export default function ClosetDrawer({
  aberto,
  onClose,
  onAbrirApp,
}: {
  aberto: boolean;
  onClose: () => void;
  onAbrirApp?: (k: AppKey) => void;
}) {
  const { pecas, looks, adicionar: addTarefa } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);

  /* ── seed automático na 1ª vez ── */
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.localStorage.getItem(SEED_FLAG)) return;
    if (pecas.pecas.length > 0) {
      window.localStorage.setItem(SEED_FLAG, "1");
      return;
    }
    pecas.adicionarVarias(
      CLOSET_SEED.map((s) => ({
        nome: s.nome,
        categoria: s.categoria,
        img: s.img,
        cor: s.cor,
        marca: s.marca,
        material: s.material,
        hierarquia: s.hierarquia,
        subcategoria: s.subcategoria,
        tags: s.tags,
      })),
    );
    window.localStorage.setItem(SEED_FLAG, "1");
  }, [pecas]);

  /* ── add peça form ── */
  const [pendente, setPendente] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [categoria, setCategoria] = useState<Categoria>("top");
  const [cor, setCor] = useState(CORES[0].nome);
  const [estacao, setEstacao] = useState<Estacao>("todas");
  const [ocasiao, setOcasiao] = useState<Ocasiao>("casual");
  const [marcadores, setMarcadores] = useState<string[]>([]);
  const [paraEstilo, setParaEstilo] = useState(false);
  const [erro, setErro] = useState("");

  /* ── tabs, filtros, seleção ── */
  const [aba, setAba] = useState<AbaTopo>("closet");
  const [filtro, setFiltro] = useState<FiltroKey | null>(null);
  const [filtroVal, setFiltroVal] = useState<Record<string, string>>({});
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [destinoAberto, setDestinoAberto] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > LIMITE_IMG) {
      setErro("imagem muito grande (máx 2mb)");
      return;
    }
    setErro("");
    const img = await lerArquivoComoDataURL(file);
    setPendente(img);
    setNome("");
    setCategoria("top");
    setCor(CORES[0].nome);
    setEstacao("todas");
    setOcasiao("casual");
    setMarcadores([]);
    setParaEstilo(false);
  }

  function toggleMarcador(m: string) {
    setMarcadores((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  }

  function salvar() {
    if (!pendente) return;
    const nomeFinal = nome.trim() || categoria;
    pecas.adicionar({
      nome: nomeFinal,
      categoria,
      img: pendente,
      cor,
      estacao,
      ocasiao,
      tags: marcadores,
      favorita: marcadores.includes("favorita"),
    });
    if (paraEstilo) {
      looks.adicionar({ label: `${nomeFinal} · ${categoria}`, img: pendente, star: false, origem: "closet" });
    }
    setPendente(null);
  }

  function toggleSel(id: string) {
    setSelecionados((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function enviarPara(destino: "provador" | "look-edits" | "sala-espera") {
    const sel = pecas.pecas.filter((p) => selecionados.includes(p.id));
    if (sel.length === 0) return;
    if (destino === "provador") {
      onAbrirApp?.("provador");
    } else if (destino === "look-edits") {
      looks.adicionar({
        label: `look · ${sel.map((p) => p.nome).slice(0, 3).join(" + ")}`,
        img: sel[0].img,
        star: false,
        pecaIds: sel.map((p) => p.id),
        origem: "closet",
      });
      onAbrirApp?.("arquivo");
    } else if (destino === "sala-espera") {
      addTarefa({
        titulo: `revisar ${sel.length} peça${sel.length > 1 ? "s" : ""}`,
        data: new Date().toISOString().slice(0, 10),
        tag: "closet",
        nota: sel.map((p) => p.nome).join(", "),
      });
    }
    setSelecionados([]);
    setDestinoAberto(false);
  }

  /* ── filtros aplicados ── */
  const pecasFiltradas = useMemo(() => {
    let arr = [...pecas.pecas];
    if (filtroVal.tipo) arr = arr.filter((p) => p.categoria === filtroVal.tipo);
    if (filtroVal.marca) arr = arr.filter((p) => (p.marca ?? "").toLowerCase() === filtroVal.marca.toLowerCase());
    if (filtroVal.hierarquia) arr = arr.filter((p) => (p.hierarquia ?? "") === filtroVal.hierarquia);
    if (filtroVal.chave === "favoritas") arr = arr.filter((p) => p.favorita || (p.tags ?? []).includes("favorita"));
    if (filtroVal["+usadas"]) arr = [...arr].sort((a, b) => (b.usos ?? 0) - (a.usos ?? 0));
    if (filtroVal["-usadas"]) arr = [...arr].sort((a, b) => (a.usos ?? 0) - (b.usos ?? 0));
    return arr;
  }, [pecas.pecas, filtroVal]);

  /* ── agrupar por subcategoria (fallback: categoria) ── */
  const grupos = useMemo(() => {
    const map = new Map<string, Peca[]>();
    for (const p of pecasFiltradas) {
      const k = p.subcategoria || p.categoria;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(p);
    }
    return Array.from(map.entries());
  }, [pecasFiltradas]);

  /* ── analytics mini ── */
  const stats = useMemo(() => {
    const total = pecas.pecas.length;
    const naoUsadas = pecas.pecas.filter((p) => (p.usos ?? 0) === 0).length;
    const favoritas = pecas.pecas.filter((p) => p.favorita || (p.tags ?? []).includes("favorita")).length;
    const porCat = CATEGORIAS.map((c) => ({ c, n: pecas.pecas.filter((p) => p.categoria === c).length })).filter(
      (x) => x.n > 0,
    );
    const maxCat = Math.max(1, ...porCat.map((x) => x.n));
    const marcas = Array.from(new Set(pecas.pecas.map((p) => p.marca).filter(Boolean))) as string[];
    return { total, naoUsadas, favoritas, porCat, maxCat, marcas };
  }, [pecas.pecas]);

  /* ── opções de filtro derivadas ── */
  const opTipos = CATEGORIAS.filter((c) => pecas.pecas.some((p) => p.categoria === c));
  const opMarcas = stats.marcas;
  const opHierarquia = Array.from(new Set(pecas.pecas.map((p) => p.hierarquia).filter(Boolean))) as string[];

  const filtrosAtivos = Object.values(filtroVal).filter(Boolean).length;

  return (
    <>
      <div className={`drawer-overlay${aberto ? " visivel" : ""}`} onClick={onClose} />
      <div className={`closet-drawer${aberto ? " aberto" : ""}`}>
        {/* HEADER + ABAS no estilo win-menubar */}
        <div className="closet-drawer-header">
          <span className="closet-drawer-title">closet · {stats.total} peças</span>
          <span className="closet-drawer-close" onClick={onClose}>✕</span>
        </div>
        <div className="hc-menubar">
          <span className={`hc-mi${aba === "closet" ? " ativo" : ""}`} onClick={() => setAba("closet")}>closet</span>
          <span className="hc-mi" onClick={() => onAbrirApp?.("provador")}>provador</span>
          <span className={`hc-mi${aba === "espera" ? " ativo" : ""}`} onClick={() => setAba("espera")}>em espera</span>
          <span className={`hc-mi${aba === "pasta" ? " ativo" : ""}`} onClick={() => setAba("pasta")}>pasta de estilo</span>
        </div>

        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />

        {/* TOOLBAR */}
        {aba === "closet" && (
          <div className="hc-tbar">
            <button className={`hc-chip${filtroVal.tipo ? " on" : ""}`} onClick={() => setFiltro(filtro === "tipo" ? null : "tipo")}>tipo {filtroVal.tipo && `· ${filtroVal.tipo}`}</button>
            <button className={`hc-chip${filtroVal.marca ? " on" : ""}`} onClick={() => setFiltro(filtro === "marca" ? null : "marca")}>marca {filtroVal.marca && `· ${filtroVal.marca}`}</button>
            <button className={`hc-chip${filtroVal.hierarquia ? " on" : ""}`} onClick={() => setFiltro(filtro === "hierarquia" ? null : "hierarquia")}>hierarquia {filtroVal.hierarquia && `· ${filtroVal.hierarquia}`}</button>
            <button className={`hc-chip${filtroVal.chave ? " on" : ""}`} onClick={() => setFiltroVal((v) => ({ ...v, chave: v.chave ? "" : "favoritas" }))}>★ chave</button>
            <button className={`hc-chip${filtroVal["+usadas"] ? " on" : ""}`} onClick={() => setFiltroVal((v) => ({ ...v, "+usadas": v["+usadas"] ? "" : "1", "-usadas": "" }))}>+usadas</button>
            <button className={`hc-chip${filtroVal["-usadas"] ? " on" : ""}`} onClick={() => setFiltroVal((v) => ({ ...v, "-usadas": v["-usadas"] ? "" : "1", "+usadas": "" }))}>-usadas</button>
            {filtrosAtivos > 0 && (
              <button className="hc-chip clear" onClick={() => { setFiltroVal({}); setFiltro(null); }}>limpar ✕</button>
            )}
            <div style={{ flex: 1 }} />
            <button className="hc-chip add" onClick={() => fileRef.current?.click()}>+ peça</button>
          </div>
        )}

        {/* dropdown de filtro */}
        {aba === "closet" && filtro && (
          <div className="hc-fd">
            {filtro === "tipo" && opTipos.map((t) => (
              <span key={t} className={`hc-fd-op${filtroVal.tipo === t ? " on" : ""}`} onClick={() => { setFiltroVal((v) => ({ ...v, tipo: filtroVal.tipo === t ? "" : t })); setFiltro(null); }}>{t}</span>
            ))}
            {filtro === "marca" && (opMarcas.length === 0
              ? <span style={{ fontSize: 8, color: "#888" }}>sem marcas registradas</span>
              : opMarcas.map((t) => (
                  <span key={t} className={`hc-fd-op${filtroVal.marca === t ? " on" : ""}`} onClick={() => { setFiltroVal((v) => ({ ...v, marca: filtroVal.marca === t ? "" : t })); setFiltro(null); }}>{t}</span>
                ))
            )}
            {filtro === "hierarquia" && opHierarquia.map((t) => (
              <span key={t} className={`hc-fd-op${filtroVal.hierarquia === t ? " on" : ""}`} onClick={() => { setFiltroVal((v) => ({ ...v, hierarquia: filtroVal.hierarquia === t ? "" : t })); setFiltro(null); }}>{t}</span>
            ))}
          </div>
        )}

        {/* mini-form de adicionar */}
        {pendente && (
          <div style={{ padding: 8, background: "#F6F6F0", borderBottom: "1px solid rgba(0,0,0,.08)", display: "flex", flexDirection: "column", gap: 5 }}>
            <img src={pendente} alt="prévia" style={{ width: "100%", height: 90, objectFit: "contain" }} />
            <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="nome" style={{ fontSize: 9, padding: "3px 5px", border: "1.5px solid #000", borderRadius: 2 }} />
            <div style={{ display: "flex", gap: 4 }}>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)} style={{ fontSize: 9, padding: "3px 5px", border: "1.5px solid #000", borderRadius: 2, flex: 1 }}>
                {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={estacao} onChange={(e) => setEstacao(e.target.value as Estacao)} style={{ fontSize: 9, padding: "3px 5px", border: "1.5px solid #000", borderRadius: 2, flex: 1 }}>
                {ESTACOES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={ocasiao} onChange={(e) => setOcasiao(e.target.value as Ocasiao)} style={{ fontSize: 9, padding: "3px 5px", border: "1.5px solid #000", borderRadius: 2, flex: 1 }}>
                {OCASIOES.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
              {CORES.map((co) => (
                <button key={co.nome} title={co.nome} onClick={() => setCor(co.nome)} style={{ width: 16, height: 16, borderRadius: "50%", background: co.hex, border: cor === co.nome ? "2px solid #81215B" : "1.5px solid #000", cursor: "pointer", padding: 0 }} />
              ))}
            </div>
            <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
              {MARCADORES_SUGERIDOS.map((m) => {
                const on = marcadores.includes(m);
                return (
                  <button key={m} onClick={() => toggleMarcador(m)} style={{ fontSize: 7, padding: "1px 5px", borderRadius: 2, cursor: "pointer", background: on ? "#81215B" : "#fff", color: on ? "#fff" : "#000", border: "1.5px solid #000", fontWeight: on ? 700 : 400 }}>{m}</button>
                );
              })}
            </div>
            <label style={{ fontSize: 8, display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={paraEstilo} onChange={(e) => setParaEstilo(e.target.checked)} />
              enviar pro arquivo de estilo
            </label>
            <div style={{ display: "flex", gap: 4 }}>
              <button onClick={() => setPendente(null)} style={{ flex: 1, fontSize: 8, padding: "4px 0", background: "#fff", border: "1.5px solid #000", borderRadius: 2, cursor: "pointer" }}>cancelar</button>
              <button onClick={salvar} style={{ flex: 1, fontSize: 8, fontWeight: 700, padding: "4px 0", background: "#81215B", color: "#fff", border: "1.5px solid #000", borderRadius: 2, cursor: "pointer" }}>salvar</button>
            </div>
            {erro && <div style={{ fontSize: 7, color: "#81215B" }}>{erro}</div>}
          </div>
        )}

        {/* CORPO conforme aba */}
        {aba === "closet" && (
          <div className="hc-canvas">
            {grupos.length === 0 && !pendente && (
              <div style={{ fontSize: 9, color: "#aaa", textAlign: "center", marginTop: 20 }}>nenhuma peça encontrada</div>
            )}
            {grupos.map(([label, lista]) => (
              <div key={label} className="hc-cat-row">
                <div className="hc-cat-header">
                  <span className="hc-cat-label">{label}</span>
                  <div className="hc-cat-linha" />
                  <span className="hc-cat-n">{lista.length}</span>
                </div>
                <div className="hc-cat-items">
                  {lista.map((p) => {
                    const on = selecionados.includes(p.id);
                    const naoUsada = (p.usos ?? 0) === 0;
                    return (
                      <div key={p.id} className={`hc-peca${on ? " sel" : ""}${naoUsada ? " unused" : ""}`} onClick={() => toggleSel(p.id)} title={`${p.nome}${p.marca ? " · " + p.marca : ""}${p.usos ? ` · ${p.usos}× usos` : ""}`}>
                        <div className="hc-peca-visual">
                          {on && <div className="hc-check">✓</div>}
                          <img src={p.img} alt={p.nome} />
                        </div>
                        <div className="hc-peca-nome">{p.nome}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* mini analytics */}
            {stats.total > 0 && (
              <div className="hc-mini-analytics">
                <div className="hc-ma-titulo">análise do closet</div>
                <div className="hc-ma-stats">
                  <div><b>{stats.total}</b><span>peças</span></div>
                  <div><b style={{ color: "#81215B" }}>{stats.naoUsadas}</b><span>sem uso</span></div>
                  <div><b>{stats.favoritas}</b><span>★ chave</span></div>
                  <div><b>{stats.marcas.length}</b><span>marcas</span></div>
                </div>
                <div style={{ marginTop: 6 }}>
                  {stats.porCat.map((b) => (
                    <div key={b.c} className="hc-ma-bar">
                      <span>{b.c}</span>
                      <div className="hc-ma-track"><div style={{ width: `${(b.n / stats.maxCat) * 100}%` }} /></div>
                      <em>{b.n}</em>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {aba === "espera" && (
          <div className="hc-canvas hc-list">
            <div className="hc-cat-header"><span className="hc-cat-label">sala de espera</span><div className="hc-cat-linha" /></div>
            {pecas.pecas.filter((p) => (p.tags ?? []).includes("espera")).length === 0 && (
              <div style={{ fontSize: 9, color: "#aaa", marginTop: 12, textAlign: "center" }}>nenhuma peça em espera. selecione peças no closet e envie pra sala de espera.</div>
            )}
            {pecas.pecas.filter((p) => (p.tags ?? []).includes("espera")).map((p) => (
              <div key={p.id} className="hc-list-row">
                <img src={p.img} alt={p.nome} />
                <span>{p.nome}</span>
              </div>
            ))}
          </div>
        )}

        {aba === "pasta" && (
          <div className="hc-canvas">
            <div className="hc-cat-header"><span className="hc-cat-label">pasta de estilo · {looks.looks.length}</span><div className="hc-cat-linha" /></div>
            <div className="hc-cat-items" style={{ marginTop: 6 }}>
              {looks.looks.length === 0 && <div style={{ fontSize: 9, color: "#aaa" }}>crie looks selecionando peças e enviando para look edits.</div>}
              {looks.looks.map((l) => (
                <div key={l.id} className="hc-peca">
                  <div className="hc-peca-visual"><img src={l.img} alt={l.label} /></div>
                  <div className="hc-peca-nome">{l.label}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PAINEL DE SELEÇÃO */}
        {selecionados.length > 0 && (
          <div className="hc-selbar">
            <div className="hc-sel-info">
              <b>{selecionados.length}</b> peça{selecionados.length > 1 ? "s" : ""} selecionada{selecionados.length > 1 ? "s" : ""}
            </div>
            <button className="hc-chip" onClick={() => setSelecionados([])}>limpar</button>
            <div style={{ position: "relative" }}>
              <button className="hc-chip add" onClick={() => setDestinoAberto((v) => !v)}>ir para ▸</button>
              {destinoAberto && (
                <div className="hc-destino">
                  <div className="hc-destino-titulo">enviar para</div>
                  <div className="hc-destino-item" onClick={() => enviarPara("provador")}>provador</div>
                  <div className="hc-destino-item" onClick={() => enviarPara("look-edits")}>look edits</div>
                  <div className="hc-destino-item" onClick={() => enviarPara("sala-espera")}>sala de espera</div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
