"use client";

import { useState } from "react";
import { ArrowUpRight, Copy, Eraser, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClienteDetail } from "@/lib/actions/leads";
import type { LeadLabel } from "@/lib/types/labels";
import { camposDocumento, definicaoDoLead, perfilDoLead } from "@/lib/lead-profiles";
import { isValidEmail } from "@/lib/email/format";
import { linkCompleto, type FormState } from "@/lib/ficha";
import { telefoneLegivel } from "@/lib/texto-mensagem";
import { CampoAniversario } from "./campo-aniversario";
import { Bloco, BOTAO, BOTAO_PERIGO, Confirmar, ICONE, Linha, TEXTO_MUDO, type Aviso } from "./partes";

type Texto = { [K in keyof FormState]: FormState[K] extends string ? K : never }[keyof FormState];

/** Tamanhos que o servidor aceita (updateClienteSchema). Sem isto, colar demais virava "não deu para salvar". */
const MAXIMO: Partial<Record<Texto, number>> = { cpf: 14, cnpj: 20, endereco: 500, responsavel: 200, aniversariante: 200, linkedin: 490, facebook: 490, instagram: 490 };

/** Quem é o lead e com quem se fala. Cada linha grava sozinha ao sair. */
export function AbaDados({ cliente, grupo, etiquetas, form, onMudar, onGravar, onAniversario, onExcluir, onLimpar, onAviso }: {
    cliente: ClienteDetail;
    grupo: boolean;
    etiquetas: LeadLabel[];
    form: FormState;
    onMudar: (m: Partial<FormState>) => void;
    onGravar: () => void;
    onAniversario: (campo: "coordenadoraAniversario" | "diretoraAniversario", valor: string) => Promise<boolean>;
    onExcluir: () => Promise<void>;
    onLimpar: () => Promise<boolean>;
    onAviso: (a: Aviso) => void;
}) {
    const [confirmando, setConfirmando] = useState<"limpar" | "excluir" | null>(null);
    const festas = cliente.canal === "festas";
    // O perfil sai das tags (lib/lead-profiles.ts). O documento olha o valor
    // GRAVADO: com o do formulário, apagar o texto sumia com o campo antes de salvar.
    const documentos = camposDocumento(perfilDoLead(etiquetas), { cpf: cliente.cpf, cnpj: cliente.cnpj });
    const instituicao = cliente.canal === "alegrando" && !grupo && definicaoDoLead(etiquetas).blocoInstituicao;

    const linha = (campo: Texto) => ({ valor: form[campo] as string, onMudar: (v: string) => onMudar({ [campo]: v }), onSair: onGravar, maximo: MAXIMO[campo] ?? 255 });
    const email = (campo: Texto, id: string) => {
        const v = (form[campo] as string).trim();
        return { ...linha(campo), id: `lead-field-${id}`, tipo: "email" as const, problema: v && !isValidEmail(v) ? "Este e-mail parece incompleto." : null };
    };
    const rede = (campo: "instagram" | "facebook" | "linkedin", rotulo: string) => (
        <Linha
            rotulo={rotulo}
            tipo="url"
            {...linha(campo)}
            // Completa o https antes de gravar, para o link abrir de qualquer lugar.
            onSair={() => { onMudar({ [campo]: linkCompleto(form[campo]) }); onGravar(); }}
            acao={form[campo].trim() && (
                <a href={linkCompleto(form[campo])} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${rotulo}`} title={`Abrir ${rotulo}`} className={ICONE}>
                    <ArrowUpRight className="h-4 w-4" />
                </a>
            )}
        />
    );
    const pessoa = (titulo: string, p: "coordenadora" | "diretora") => (
        <Bloco titulo={titulo} key={p}>
            <Linha rotulo="Nome" {...linha(`${p}Nome`)} />
            <Linha rotulo="Telefone" tipo="tel" {...linha(`${p}Numero`)} />
            <Linha rotulo="E-mail" {...email(`${p}Email`, `${p}_email`)} />
            <Linha rotulo="CPF" modo="numeric" {...linha(`${p}Cpf`)} />
            <div className="pt-1.5">
                <p className="mb-1 text-[12px] leading-4 text-[#676057] dark:text-[#94a3b8]">Aniversário</p>
                <CampoAniversario
                    inicial={p === "coordenadora" ? cliente.coordenadoraAniversario : cliente.diretoraAniversario}
                    rotulo={`Aniversário da ${p}`}
                    onSalvar={(v) => onAniversario(`${p}Aniversario`, v)}
                />
            </div>
        </Bloco>
    );

    return (
        <>
            <Bloco titulo={grupo ? "Grupo" : festas ? "Contato" : "Local"}>
                <Linha rotulo={grupo ? "Nome do grupo" : festas ? "Nome" : "Nome do local"} {...linha("nome")} />
                {!grupo && !festas && <Linha rotulo="Responsável" {...linha("responsavel")} />}
                {festas && <Linha rotulo="Aniversariante" {...linha("aniversariante")} />}
                {!grupo && !festas && documentos.map((d) => <Linha key={d} rotulo={d.toUpperCase()} modo="numeric" {...linha(d)} />)}
                {!festas && <Linha rotulo="Endereço" {...linha("endereco")} />}
                <Linha
                    rotulo={grupo ? "Código do grupo" : "Telefone"}
                    valor={grupo ? cliente.telefone : telefoneLegivel(cliente.telefone)}
                    travado
                    acao={!grupo && (
                        <button type="button" aria-label="Copiar o telefone" title="Copiar o telefone" className={ICONE} onClick={() => {
                            navigator.clipboard.writeText(cliente.telefone).then(
                                () => onAviso({ type: "success", text: "Telefone copiado" }),
                                () => onAviso({ type: "error", text: "O navegador não deixou copiar." }),
                            );
                        }}>
                            <Copy className="h-4 w-4" />
                        </button>
                    )}
                />
                {!festas && <Linha rotulo="E-mail principal" {...email("email", "email")} />}
                {instituicao && <Linha rotulo="E-mail da instituição" {...email("instituicaoEmail", "instituicao_email")} />}
            </Bloco>

            {instituicao && [pessoa("Coordenadora", "coordenadora"), pessoa("Diretora", "diretora")]}

            <Bloco titulo="Redes sociais">
                {rede("instagram", "Instagram")}
                {rede("facebook", "Facebook")}
                {rede("linkedin", "LinkedIn")}
            </Bloco>

            <Bloco titulo="Cuidado">
                {confirmando === "limpar" ? (
                    <Confirmar
                        perigo
                        sim="Apagar as mensagens"
                        pergunta={<>Apagar do CRM todas as mensagens de <b>{cliente.nome || telefoneLegivel(cliente.telefone)}</b>? No celular do cliente elas continuam. Não dá para desfazer.</>}
                        onNao={() => setConfirmando(null)}
                        onSim={async () => { if (await onLimpar()) setConfirmando(null); }}
                    />
                ) : confirmando === "excluir" ? (
                    <Confirmar
                        perigo
                        sim="Excluir para sempre"
                        pergunta={<>Excluir <b>{cliente.nome || telefoneLegivel(cliente.telefone)}</b>? Somem a ficha, as mensagens, as tarefas, os passeios e os contratos. Não dá para desfazer.</>}
                        onNao={() => setConfirmando(null)}
                        onSim={onExcluir}
                    />
                ) : (
                    <>
                        <div className="mt-2 flex flex-col gap-1.5">
                            <button type="button" onClick={() => setConfirmando("limpar")} className={cn(BOTAO, "justify-start")}><Eraser className="h-4 w-4" />Limpar conversa</button>
                            <button type="button" onClick={() => setConfirmando("excluir")} className={cn(BOTAO_PERIGO, "justify-start")}><Trash2 className="h-4 w-4" />{grupo ? "Excluir grupo do CRM" : "Excluir lead"}</button>
                        </div>
                        <p className={cn(TEXTO_MUDO, "mt-2")}>As duas pedem confirmação.</p>
                    </>
                )}
            </Bloco>
        </>
    );
}
