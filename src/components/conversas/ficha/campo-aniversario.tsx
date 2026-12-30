"use client";

import { useId, useState } from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FOCO } from "@/components/ui/janela";
import { ANO_MINIMO, dataParaIso, hojeIso, isoParaTexto, lerData, mascararData } from "@/lib/data-aniversario";
import { BOTAO, CAMPO_FICHA, ICONE } from "./partes";

/**
 * Campo de data com baseline próprio: guarda o último valor PERSISTIDO e só
 * chama `onSalvar` quando o conteúdo mudou de verdade.
 *
 * O baseline mora aqui, e não na prop `cliente`, porque a prop não é
 * recarregada depois de salvar: comparar com ela fazia "preencher e depois
 * apagar" ser descartado em silêncio. Quem monta passa `key` com o telefone,
 * então trocar de lead remonta com o valor certo.
 *
 * Grava em EXATAMENTE três eventos: dia escolhido no calendário, data digitada
 * completa e válida, e "Limpar". Nunca no blur: o blur não sabe se o texto é
 * uma data, e decidir por ele gravaria (ou descartaria) dado errado no meio da
 * edição. O que não grava fica dito embaixo do campo, nunca em silêncio.
 */
export function CampoAniversario({ inicial, rotulo, onSalvar }: {
    inicial: string | null;
    rotulo: string;
    /** Devolve `false` se não gravou: o campo volta a oferecer a gravação. */
    onSalvar: (valor: string) => Promise<boolean>;
}) {
    const [texto, setTexto] = useState(isoParaTexto(inicial));
    const [persistido, setPersistido] = useState(inicial ?? "");
    const [focado, setFocado] = useState(false);
    const [aberto, setAberto] = useState(false);
    const idAviso = useId();

    const leitura = lerData(texto, hojeIso());
    const aviso =
        leitura.tipo === "invalida" ? `${leitura.motivo} Nada foi salvo.`
        // Incompleto e vazio só avisam fora do foco: no meio da digitação é ruído.
        : focado ? null
        : leitura.tipo === "incompleta" ? "Data incompleta: dd/mm/aaaa, com o ano. Nada foi salvo."
        // Apagar o texto não apaga a data: quem apaga é o Limpar, que vem junto.
        : leitura.tipo === "vazio" && persistido ? "Campo vazio não apaga a data salva."
        : null;
    const ofereceLimpar = !focado && leitura.tipo === "vazio" && !!persistido;

    function salvar(iso: string) {
        if (iso === persistido) return;
        const antes = persistido;
        setPersistido(iso);
        void onSalvar(iso).then((ok) => { if (!ok) setPersistido((p) => (p === iso ? antes : p)); });
    }

    function digitar(bruto: string) {
        const novo = mascararData(bruto);
        setTexto(novo);
        const l = lerData(novo, hojeIso());
        if (l.tipo === "ok") salvar(l.iso);
    }

    function escolher(dia: Date) {
        const iso = dataParaIso(dia);
        setTexto(isoParaTexto(iso));
        salvar(iso);
        setAberto(false);
    }

    function limpar() {
        setTexto("");
        salvar("");
        setAberto(false);
    }

    // O calendário abre no que está digitado (se for data), senão no salvo.
    const selecionado = leitura.tipo === "ok" ? leitura.iso : persistido;
    const diaSelecionado = selecionado ? new Date(`${selecionado}T12:00:00`) : undefined;

    return (
        <div>
            <div className="relative">
                <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="dd/mm/aaaa"
                    maxLength={10}
                    value={texto}
                    aria-label={rotulo}
                    aria-invalid={aviso && leitura.tipo !== "vazio" ? true : undefined}
                    aria-describedby={aviso ? idAviso : undefined}
                    onChange={(e) => digitar(e.target.value)}
                    onFocus={() => setFocado(true)}
                    onBlur={() => setFocado(false)}
                    className={cn(CAMPO_FICHA, "h-9 pr-10 tabular-nums aria-invalid:border-[#B3261E] dark:aria-invalid:border-[#FFB4AB] [@media(hover:none)]:h-10")}
                />
                <Popover open={aberto} onOpenChange={setAberto}>
                    <PopoverTrigger asChild>
                        <button
                            type="button"
                            aria-label={`Abrir calendário: ${rotulo}`}
                            className={cn(ICONE, "absolute right-0.5 top-1/2 -translate-y-1/2")}
                        >
                            <CalendarDays className="h-4 w-4" />
                        </button>
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-auto rounded-[18px] border-[#E6DDCD] bg-white p-0 dark:border-[#3d4a60] dark:bg-[#1e2536]">
                        <Calendar
                            mode="single"
                            required
                            captionLayout="dropdown"
                            startMonth={new Date(ANO_MINIMO, 0)}
                            endMonth={new Date()}
                            disabled={{ after: new Date() }}
                            selected={diaSelecionado}
                            defaultMonth={diaSelecionado}
                            onSelect={escolher}
                            classNames={{
                                dropdowns: "flex items-center gap-1.5",
                                dropdown_root: "relative inline-flex h-8 items-center rounded-[10px] bg-[#F6F1E7] px-2 focus-within:ring-[3px] focus-within:ring-[#6D8BD9] dark:bg-[#141c2c]",
                                dropdown: "absolute inset-0 w-full opacity-0 cursor-pointer appearance-none",
                                caption_label: "inline-flex items-center gap-1 text-sm font-semibold capitalize text-[#191918] dark:text-white pointer-events-none",
                                chevron: "text-[#676057] dark:text-[#94a3b8]",
                            }}
                        />
                        <div className="flex justify-end border-t border-[#E6DDCD] dark:border-[#3d4a60] px-3 py-2">
                            <button
                                type="button"
                                onClick={limpar}
                                disabled={!texto && !persistido}
                                className={BOTAO}
                            >
                                Limpar
                            </button>
                        </div>
                    </PopoverContent>
                </Popover>
            </div>
            {/* Sempre montado: região aria-live só é anunciada se já existia
                antes do texto mudar. Vazia, não ocupa altura. */}
            <p id={idAviso} aria-live="polite" className={cn("text-[12px] leading-[17px] text-[#B3261E] dark:text-[#FFB4AB]", aviso && "mt-1")}>
                {aviso}
                {ofereceLimpar && (
                    <>
                        {" "}
                        <button
                            type="button"
                            onClick={limpar}
                            className={cn("font-bold underline underline-offset-2", FOCO)}
                        >
                            Limpar
                        </button>
                    </>
                )}
            </p>
        </div>
    );
}
