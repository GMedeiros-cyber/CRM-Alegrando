"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Crop, Eraser, Loader2, Pencil, RotateCcw, RotateCw, Trash2, Undo2, X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { cortar, EDIT_STATE_VAZIO, girar, houveEdicao, type EditState, type Traco } from "@/lib/editor-imagem";

export type { EditState } from "@/lib/editor-imagem";

/**
 * Editor da bandeja de anexos: cortar, girar e desenhar antes de enviar.
 *
 * Duas decisões que não são estilo, são o que faz funcionar:
 * 1. **Duas camadas de canvas.** Foto embaixo, traços em cima. A borracha é
 *    `destination-out` na de cima; num canvas só ela apagaria a foto junto.
 * 2. **Desfazer guarda o estado, não pixels.** Uma cópia por traço estoura a
 *    memória num print grande. As contas de girar e cortar ficam em
 *    `lib/editor-imagem.ts`, com teste.
 */
export interface ImageEditorProps {
    file: File;
    legendaInicial: string;
    estadoInicial?: EditState | null;
    onSalvar: (r: { file: File; legenda: string; estado: EditState }) => void;
    onCancelar: () => void;
}

// Explícita: herdar o padrão faz o resultado variar por navegador.
const JPEG_Q = 0.92;
/** Safari do iPhone não aguenta canvas acima de 16 megapixels: a foto saía preta. */
const LADO_MAXIMO = 4096;

/** Tipo real pelos primeiros bytes: HEIC de iPhone chega com nome de .jpg. */
export async function lerBytesMagicos(file: File): Promise<string> {
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const asc = String.fromCharCode(...b.map((x) => (x >= 32 && x < 127 ? x : 46)));
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
    if (b[0] === 0x89 && asc.startsWith(".PNG")) return "png";
    if (asc.startsWith("GIF8")) return "gif";
    if (asc.startsWith("RIFF") && asc.slice(8, 12) === "WEBP") return "webp";
    if (asc.slice(4, 8) === "ftyp") return "heic";
    return "outro";
}

const CORES = [
    { hex: "#EF4444", nome: "Vermelho" }, { hex: "#F59E0B", nome: "Amarelo" }, { hex: "#22C55E", nome: "Verde" },
    { hex: "#FF6B2C", nome: "Laranja" }, { hex: "#171614", nome: "Preto" }, { hex: "#FFFFFF", nome: "Branco" },
];
/** Em pixels de TELA. A foto de 4000px aparece reduzida, então o traço é ampliado. */
const ESPESSURAS = [{ px: 3, nome: "Fino" }, { px: 6, nome: "Médio" }, { px: 12, nome: "Grosso" }];

const FOCO = "outline-none focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9]";
const FERRAMENTA = cn("flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-[12px] px-2.5 text-[13px] font-bold transition-colors disabled:opacity-35", FOCO);
const ligada = (v: boolean) => cn(FERRAMENTA, v ? "bg-white text-[#171614]" : "bg-[#2B2824] text-white hover:bg-[#3B3732]");

type Fonte = { desenho: CanvasImageSource; w: number; h: number };

export function ImageEditor({ file, legendaInicial, estadoInicial, onSalvar, onCancelar }: ImageEditorProps) {
    const baseRef = useRef<HTMLCanvasElement>(null);
    const drawRef = useRef<HTMLCanvasElement>(null);
    const [fonte, setFonte] = useState<Fonte | null>(null);
    const [erro, setErro] = useState<string | null>(null);
    const [legenda, setLegenda] = useState(legendaInicial);

    const inicial = estadoInicial ?? EDIT_STATE_VAZIO;
    const [estado, setEstado] = useState<EditState>(inicial);
    /** Estados anteriores: desfaz traço, giro e corte, na ordem em que foram feitos. */
    const [passado, setPassado] = useState<EditState[]>([]);
    const mudar = useCallback((novo: EditState) => { setPassado((p) => [...p.slice(-49), estado]); setEstado(novo); }, [estado]);

    const [ferramenta, setFerramenta] = useState<"desenhar" | "borracha" | "cortar">("desenhar");
    const [cor, setCor] = useState(CORES[0].hex);
    const [espessura, setEspessura] = useState(ESPESSURAS[1].px);
    const [sel, setSel] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
    const [emCurso, setEmCurso] = useState<Traco | null>(null);
    const arrastando = useRef(false);
    const [salvando, setSalvando] = useState(false);
    const [saindo, setSaindo] = useState(false);

    useEffect(() => {
        // `vivo`: no StrictMode o efeito roda duas vezes, e o erro órfão do
        // primeiro aparecia com a imagem válida já carregada pelo segundo.
        let vivo = true;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            if (!vivo) return;
            const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
            if (escala === 1) { setFonte({ desenho: img, w: img.naturalWidth, h: img.naturalHeight }); return; }
            const menor = document.createElement("canvas");
            menor.width = Math.round(img.naturalWidth * escala);
            menor.height = Math.round(img.naturalHeight * escala);
            menor.getContext("2d")!.drawImage(img, 0, 0, menor.width, menor.height);
            setFonte({ desenho: menor, w: menor.width, h: menor.height });
        };
        img.onerror = async () => {
            URL.revokeObjectURL(url);
            const tipo = await lerBytesMagicos(file).catch(() => "outro");
            if (vivo) setErro(tipo === "heic"
                ? "Esta foto está no formato HEIC, do iPhone, que o navegador não abre. Dá para enviar sem editar, ou salvar como JPG antes."
                : "Não deu para abrir esta imagem. Dá para enviar sem editar.");
        };
        img.src = url;
        return () => { vivo = false; };
    }, [file]);

    const deitada = estado.rotacao === 90 || estado.rotacao === 270;
    const inteira = fonte ? { w: deitada ? fonte.h : fonte.w, h: deitada ? fonte.w : fonte.h } : { w: 1, h: 1 };
    const quadro = estado.corte ?? { x: 0, y: 0, ...inteira };

    // Foto: só refaz quando gira ou corta.
    const { rotacao, corte } = estado;
    useEffect(() => {
        const base = baseRef.current, draw = drawRef.current;
        if (!fonte || !base || !draw) return;
        const vira = rotacao === 90 || rotacao === 270;
        const lw = vira ? fonte.h : fonte.w, lh = vira ? fonte.w : fonte.h;
        const c = corte ?? { x: 0, y: 0, w: lw, h: lh };
        base.width = draw.width = Math.round(c.w);
        base.height = draw.height = Math.round(c.h);
        const ctx = base.getContext("2d")!;
        ctx.translate(-c.x + lw / 2, -c.y + lh / 2);
        ctx.rotate((rotacao * Math.PI) / 180);
        ctx.drawImage(fonte.desenho, -fonte.w / 2, -fonte.h / 2);
    }, [fonte, rotacao, corte]);

    // Traços: camada inteira a partir da lista.
    useEffect(() => {
        const cv = drawRef.current;
        if (!cv || !fonte) return;
        const ctx = cv.getContext("2d")!;
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.lineCap = ctx.lineJoin = "round";
        for (const t of emCurso ? [...estado.tracos, emCurso] : estado.tracos) {
            ctx.globalCompositeOperation = t.borracha ? "destination-out" : "source-over";
            ctx.strokeStyle = t.cor;
            ctx.lineWidth = t.espessura;
            ctx.beginPath();
            t.pontos.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
            if (t.pontos.length === 1) ctx.lineTo(t.pontos[0].x + 0.1, t.pontos[0].y);
            ctx.stroke();
        }
        ctx.globalCompositeOperation = "source-over";
    }, [estado, emCurso, fonte]);

    /** Ponteiro na tela → pixel da imagem, e quantos pixels da imagem cabem em um da tela. */
    function noCanvas(e: React.PointerEvent) {
        const cv = drawRef.current!;
        const r = cv.getBoundingClientRect();
        const escala = cv.width / r.width;
        return { x: (e.clientX - r.left) * escala, y: (e.clientY - r.top) * escala, escala };
    }
    function aoApertar(e: React.PointerEvent) {
        if (!fonte || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const { x, y, escala } = noCanvas(e);
        arrastando.current = true;
        if (ferramenta === "cortar") setSel({ x, y, w: 0, h: 0 });
        else setEmCurso({ pontos: [{ x, y }], cor, espessura: espessura * escala * (ferramenta === "borracha" ? 2.5 : 1), borracha: ferramenta === "borracha" });
    }
    function aoMover(e: React.PointerEvent) {
        if (!arrastando.current) return;
        const { x, y } = noCanvas(e);
        if (ferramenta === "cortar") setSel((s) => s && { ...s, w: x - s.x, h: y - s.y });
        else setEmCurso((t) => t && { ...t, pontos: [...t.pontos, { x, y }] });
    }
    function aoSoltar() {
        if (!arrastando.current) return;
        arrastando.current = false;
        if (emCurso) { mudar({ ...estado, tracos: [...estado.tracos, emCurso] }); setEmCurso(null); }
    }

    const desfazer = useCallback(() => {
        const anterior = passado.at(-1);
        if (!anterior) return;
        setEstado(anterior);
        setPassado((p) => p.slice(0, -1));
    }, [passado]);

    function aplicarCorte() {
        if (sel) { const novo = cortar(estado, sel, quadro); if (novo !== estado) mudar(novo); }
        setSel(null);
        setFerramenta("desenhar");
    }

    const mexeu = passado.length > 0 || legenda !== legendaInicial;
    const tentarSair = () => { if (mexeu && !saindo) setSaindo(true); else onCancelar(); };

    async function salvar() {
        if (!houveEdicao(estado)) {
            // Abriu, olhou, salvou: o arquivo original segue intacto.
            onSalvar({ file, legenda, estado });
            return;
        }
        setSalvando(true);
        try {
            const saida = document.createElement("canvas");
            saida.width = baseRef.current!.width;
            saida.height = baseRef.current!.height;
            const c = saida.getContext("2d")!;
            c.drawImage(baseRef.current!, 0, 0);
            c.drawImage(drawRef.current!, 0, 0);
            const png = file.type === "image/png";
            const tipo = png ? "image/png" : "image/jpeg";
            const blob = await new Promise<Blob | null>((ok) => saida.toBlob(ok, tipo, JPEG_Q));
            if (!blob) throw new Error("toBlob devolveu nulo");
            onSalvar({ file: new File([blob], file.name.replace(/(\.[^.]+)?$/, png ? ".png" : ".jpg"), { type: tipo }), legenda, estado });
        } catch (e) {
            // Não fecha: perder a edição sem aviso é pior que o erro.
            console.error("[editor]", e);
            setErro("Não deu para salvar a imagem editada. Tente de novo ou envie sem editar.");
            setSalvando(false);
        }
    }

    const pct = (v: number, total: number) => `${(v / total) * 100}%`;

    return (
        <DialogPrimitive.Root open onOpenChange={(v) => { if (!v) tentarSair(); }}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 animate-in fade-in-0" />
                <DialogPrimitive.Content
                    aria-describedby={undefined}
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); desfazer(); }
                    }}
                    className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#171614] text-white outline-none animate-in fade-in-0 zoom-in-95 md:inset-auto md:left-1/2 md:top-1/2 md:h-[min(860px,94dvh)] md:w-[min(960px,94vw)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px]"
                >
                    <div className="flex shrink-0 items-center gap-3 px-4 py-3 md:px-5">
                        <div className="min-w-0 flex-1">
                            <DialogPrimitive.Title className="font-titulo text-[18px] font-semibold leading-6">Editar imagem</DialogPrimitive.Title>
                            <p className="truncate text-[12.5px] text-[#C9C1B3]">{file.name}</p>
                        </div>
                        <button type="button" onClick={tentarSair} aria-label="Fechar sem salvar" className={cn(ligada(false), "w-10")}><X className="h-[18px] w-[18px]" /></button>
                    </div>

                    <div className="min-h-0 flex-1 px-3 pb-3 md:px-5"><div className="flex h-full items-center justify-center [container-type:size]">
                        {erro && !fonte ? (
                            <p role="alert" className="max-w-sm text-center text-[14px] leading-6 text-[#FFD2BC]">{erro}</p>
                        ) : !fonte ? (
                            <Loader2 className="h-6 w-6 animate-spin text-[#C9C1B3]" aria-label="Abrindo a imagem" />
                        ) : (
                            // Cabe na área disponível pelos dois lados, sem rolagem: rolar
                            // e desenhar com o mesmo dedo não funciona.
                            <div className="relative touch-none select-none" style={{ aspectRatio: `${quadro.w} / ${quadro.h}`, width: `min(100cqw, ${(100 * quadro.w) / quadro.h}cqh)` }}>
                                <canvas ref={baseRef} className="absolute inset-0 h-full w-full rounded-[14px]" />
                                <canvas
                                    ref={drawRef}
                                    aria-label="Área de desenho"
                                    className="absolute inset-0 h-full w-full cursor-crosshair rounded-[14px]"
                                    onPointerDown={aoApertar}
                                    onPointerMove={aoMover}
                                    onPointerUp={aoSoltar}
                                    onPointerCancel={aoSoltar}
                                />
                                {ferramenta === "cortar" && sel && (
                                    <div
                                        className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.5)]"
                                        style={{
                                            left: pct(Math.min(sel.x, sel.x + sel.w), quadro.w), top: pct(Math.min(sel.y, sel.y + sel.h), quadro.h),
                                            width: pct(Math.abs(sel.w), quadro.w), height: pct(Math.abs(sel.h), quadro.h),
                                        }}
                                    />
                                )}
                            </div>
                        )}
                    </div></div>

                    {fonte && (
                        <div role="toolbar" aria-label="Ferramentas" className="flex shrink-0 flex-wrap items-center justify-center gap-1.5 px-3 pb-3">
                            {ferramenta === "cortar" ? (
                                <>
                                    <p className="px-2 text-[13px] text-[#C9C1B3]">Arraste sobre a parte que fica.</p>
                                    <button type="button" onClick={() => { setSel(null); setFerramenta("desenhar"); }} className={ligada(false)}>Cancelar</button>
                                    <button type="button" onClick={aplicarCorte} disabled={!sel || Math.abs(sel.w) < 8} className={ligada(true)}><Check className="h-4 w-4" />Aplicar corte</button>
                                </>
                            ) : (
                                <>
                                    <button type="button" aria-pressed={ferramenta === "desenhar"} onClick={() => setFerramenta("desenhar")} className={ligada(ferramenta === "desenhar")}><Pencil className="h-4 w-4" />Desenhar</button>
                                    <button type="button" aria-pressed={ferramenta === "borracha"} onClick={() => setFerramenta("borracha")} aria-label="Borracha" title="Borracha" className={ligada(ferramenta === "borracha")}><Eraser className="h-4 w-4" /></button>
                                    <button type="button" onClick={() => setFerramenta("cortar")} className={ligada(false)}><Crop className="h-4 w-4" />Cortar</button>
                                    <button type="button" onClick={() => mudar(girar(estado, -1, inteira))} aria-label="Girar à esquerda" title="Girar à esquerda" className={ligada(false)}><RotateCcw className="h-4 w-4" /></button>
                                    <button type="button" onClick={() => mudar(girar(estado, 1, inteira))} aria-label="Girar à direita" title="Girar à direita" className={ligada(false)}><RotateCw className="h-4 w-4" /></button>
                                    {ESPESSURAS.map((e) => (
                                        <button key={e.px} type="button" aria-pressed={espessura === e.px} onClick={() => setEspessura(e.px)} aria-label={`Traço ${e.nome.toLowerCase()}`} title={e.nome} className={ligada(espessura === e.px)}>
                                            <span className="rounded-full bg-current" style={{ width: e.px + 3, height: e.px + 3 }} />
                                        </button>
                                    ))}
                                    {CORES.map((c) => (
                                        <button key={c.hex} type="button" aria-pressed={cor === c.hex} onClick={() => { setCor(c.hex); setFerramenta("desenhar"); }} aria-label={c.nome} title={c.nome} className={ligada(cor === c.hex)}>
                                            <span className="h-5 w-5 rounded-full ring-1 ring-white/50" style={{ background: c.hex }} />
                                        </button>
                                    ))}
                                    <button type="button" onClick={desfazer} disabled={passado.length === 0} aria-label="Desfazer" title="Desfazer (Ctrl+Z)" className={ligada(false)}><Undo2 className="h-4 w-4" /></button>
                                    <button type="button" onClick={() => mudar({ ...estado, tracos: [] })} disabled={estado.tracos.length === 0} aria-label="Apagar o desenho" title="Apagar o desenho" className={ligada(false)}><Trash2 className="h-4 w-4" /></button>
                                </>
                            )}
                        </div>
                    )}

                    {saindo ? (
                        <div role="alertdialog" aria-label="Descartar a edição?" className="flex shrink-0 flex-wrap items-center gap-2 bg-[#2B2824] px-4 py-3 md:px-5">
                            <p className="min-w-[160px] flex-1 text-[14px] font-semibold">Descartar o que você mudou?</p>
                            <button type="button" autoFocus onClick={() => setSaindo(false)} className={cn(ligada(true), "h-11 px-4")}>Continuar editando</button>
                            <button type="button" onClick={onCancelar} className={cn(ligada(false), "h-11 bg-[#B3261E] px-4 hover:bg-[#8F1D17]")}>Descartar</button>
                        </div>
                    ) : (
                        <div className="flex shrink-0 items-end gap-2 px-3 pb-3 md:px-5 md:pb-5">
                            {erro && fonte && <p role="alert" className="flex-1 text-[13px] text-[#FFD2BC]">{erro}</p>}
                            <textarea value={legenda} onChange={(e) => setLegenda(e.target.value)} rows={1} aria-label="Legenda" placeholder="Escreva uma legenda" className={cn("h-11 min-w-0 flex-1 resize-none rounded-[14px] bg-[#2B2824] px-3.5 py-2.5 text-[14px] leading-6 text-white placeholder:text-[#C9C1B3] [@media(hover:none)]:text-[16px]", FOCO)} />
                            <button type="button" onClick={() => void salvar()} disabled={!fonte || salvando || ferramenta === "cortar"} className={cn("flex h-11 shrink-0 items-center gap-2 rounded-[14px] bg-[#FF6B2C] px-5 text-[14px] font-bold text-[#171614] hover:bg-[#FF8350] disabled:opacity-40", FOCO)}>
                                {salvando && <Loader2 className="h-4 w-4 animate-spin" />}Salvar
                            </button>
                        </div>
                    )}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
