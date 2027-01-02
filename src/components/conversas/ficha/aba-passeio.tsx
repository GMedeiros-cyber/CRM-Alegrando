"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BotaoQueTrabalha } from "@/components/ui/botao-vidro";
import { Switch } from "@/components/ui/switch";
import { FOCO } from "@/components/ui/janela";
import { listContratos, updateContrato, type Contrato } from "@/lib/actions/contratos";
import { STATUS_CONTRATO, type StatusContrato } from "@/lib/contratos-status";
import type { ClienteDetail } from "@/lib/actions/leads";
import type { LeadLabel } from "@/lib/types/labels";
import { definicaoDoLead } from "@/lib/lead-profiles";
import { HORAS_DO_ENVIO } from "@/lib/automaticas";
import { contratoEmDestaque, dataBr, dataCurta, FORM_VAZIO, linkCompleto, situacaoFollowup } from "@/lib/ficha";
import { diaEmSaoPaulo, diasDesdeOPasseio } from "@/lib/hora-sao-paulo";
import { formatarInteiroBR, formatarMoedaBR } from "@/lib/numero-br";
import { telefoneLegivel } from "@/lib/texto-mensagem";
import { baixarContrato } from "./baixar-contrato";
import { ContratoJanela, ROTULO_STATUS, SEM_REDE } from "./contrato-janela";
import { Escolha } from "./escolha";
import { Bloco, BOTAO, BOTAO_FORTE, CAMPO_FICHA, Confirmar, ICONE, TEXTO_MUDO, type Aviso } from "./partes";
import type { Ficha } from "./use-ficha";

/** "13/03, 09:00" no fuso de quem olha. */
const quando = (iso: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ") : "data não registrada");
const OPCOES_STATUS = STATUS_CONTRATO.map((s) => ({ valor: s, rotulo: ROTULO_STATUS[s] }));
const forte = "font-bold text-[#171614] dark:text-white";

export function AbaPasseio({ cliente, etiquetas, ficha, carregandoAgenda, versao, onAviso }: {
    cliente: ClienteDetail;
    etiquetas: LeadLabel[];
    ficha: Ficha;
    carregandoAgenda: boolean;
    versao?: number;
    onAviso: (a: Aviso) => void;
}) {
    const nome = ficha.form.nome.trim() || telefoneLegivel(cliente.telefone);
    return (
        <>
            {definicaoDoLead(etiquetas).contratos && <Contratos leadId={cliente.id} nome={nome} versao={versao} onAviso={onAviso} />}
            <Followup ficha={ficha} nome={nome} />
            <Fotos ficha={ficha} nome={nome} semNome={!ficha.form.nome.trim()} />
            <Agenda ficha={ficha} carregando={carregandoAgenda} telefone={cliente.telefone} />
            <Anteriores ficha={ficha} />
        </>
    );
}

function Contratos({ leadId, nome, versao, onAviso }: { leadId: string; nome: string; versao?: number; onAviso: (a: Aviso) => void }) {
    const [lista, setLista] = useState<Contrato[] | "carregando" | "erro">("carregando");
    /** `null` = fechada; "novo" ou o contrato aberto. */
    const [janela, setJanela] = useState<Contrato | "novo" | null>(null);

    const carregar = useCallback(() => {
        listContratos(leadId).then((r) => setLista(r.ok ? r.contratos : "erro"), () => setLista("erro"));
    }, [leadId]);
    useEffect(carregar, [carregar, versao]);

    const trocar = (c: Contrato) => setLista((l) => (Array.isArray(l) ? (l.some((x) => x.id === c.id) ? l.map((x) => (x.id === c.id ? c : x)) : [c, ...l]) : [c]));

    async function mudarStatus(c: Contrato, status: StatusContrato) {
        trocar({ ...c, status });
        const r = await updateContrato(c.id, { status }).catch(() => SEM_REDE);
        trocar(r.ok ? r.contrato : c);
        if (!r.ok) onAviso({ type: "error", text: r.error });
    }

    const hoje = diaEmSaoPaulo(new Date());
    const contratos = Array.isArray(lista) ? lista : [];
    const destaque = contratoEmDestaque(contratos, hoje);
    const outros = contratos.filter((c) => c.id !== destaque?.id).sort((a, b) => (b.dataPasseio ?? "").localeCompare(a.dataPasseio ?? ""));

    return (
        <>
            {lista === "carregando" ? (
                <div role="status" aria-label="Carregando os contratos" className="h-[178px] animate-pulse rounded-[20px] bg-[#EFE8DB] motion-reduce:animate-none dark:bg-[#1e2536]" />
            ) : lista === "erro" ? (
                <Bloco titulo="Contratos" acao={<button type="button" className={BOTAO} onClick={() => { setLista("carregando"); carregar(); }}>Tentar de novo</button>}>
                    <p className={TEXTO_MUDO}>Não deu para carregar. Nada foi perdido.</p>
                </Bloco>
            ) : destaque ? (
                <section aria-label="Passeio em destaque" className="@container rounded-[20px] bg-[#171614] p-4 text-white dark:bg-[#0c1220]">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] text-[#C9C1B3]">{!destaque.dataPasseio ? "Passeio sem data" : destaque.dataPasseio >= hoje ? "Próximo passeio" : "Último passeio"}</span>
                        <Escolha rotulo="Situação do contrato" valor={destaque.status} opcoes={OPCOES_STATUS} onEscolher={(s) => void mudarStatus(destaque, s as StatusContrato)} className="bg-[#332F2A] text-white hover:bg-[#4A443D]" />
                    </div>
                    <h3 className="mb-3 mt-1.5 break-words font-titulo text-[19px] font-semibold leading-6 tracking-[-0.01em]">{destaque.destino || "Sem destino"}</h3>
                    <dl className="flex flex-wrap justify-between gap-x-3 gap-y-2">
                        {([["Data", dataCurta(destaque.dataPasseio, hoje)], ["Alunos", destaque.qtdAlunos], ["Profs.", destaque.qtdProfessores], ["Total", destaque.valorTotal === null ? null : formatarMoedaBR(destaque.valorTotal).replace(/,00$/, "")]] as const).map(([r, v]) => (
                            <div key={r}><dt className="text-[12px] text-[#C9C1B3]">{r}</dt><dd className="text-[14.5px] font-bold tabular-nums">{typeof v === "number" ? formatarInteiroBR(v) : v ?? "A definir"}</dd></div>
                        ))}
                    </dl>
                    <div className="mt-3.5 flex gap-1.5">
                        <div className="min-w-0 flex-1">
                            <BotaoQueTrabalha
                                rotulo={`Gerar contrato de ${destaque.destino || "passeio sem destino"}`}
                                trabalhando="Gerando"
                                pronto="Contrato baixado"
                                falhou="Não foi gerado"
                                aoClicar={() => baixarContrato(destaque.id).catch((e: Error) => { onAviso({ type: "error", text: e.message }); throw e; })}
                            >
                                Gerar contrato
                            </BotaoQueTrabalha>
                        </div>
                        <button type="button" onClick={() => setJanela(destaque)} aria-label="Editar o contrato" title="Editar o contrato" className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-[#332F2A] text-white transition-colors hover:bg-[#4A443D]", FOCO)}><Pencil className="h-4 w-4" /></button>
                    </div>
                </section>
            ) : (
                <section aria-label="Contratos" className="rounded-[20px] bg-[#171614] p-4 text-white dark:bg-[#0c1220]">
                    <h3 className="font-titulo text-[17px] font-semibold tracking-[-0.01em]">Nenhum contrato ainda</h3>
                    <p className="mb-3 mt-1 text-[13px] leading-[18px] text-[#C9C1B3]">Preencha data, destino e valores: o Word sai pronto para enviar.</p>
                    <button type="button" onClick={() => setJanela("novo")} className={cn("flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#FF6B2C] text-[13.5px] font-bold text-[#171614] transition-colors hover:bg-[#FF8350]", FOCO)}><Plus className="h-4 w-4" />Novo contrato</button>
                </section>
            )}

            {destaque && (
                <Bloco titulo={outros.length > 0 ? "Outros contratos" : "Contrato de outro passeio"} acao={<button type="button" onClick={() => setJanela("novo")} aria-label="Novo contrato" className={BOTAO}><Plus className="h-3.5 w-3.5" />Novo</button>}>
                    {outros.length > 0 && (
                        <ul className="-mx-1.5 mt-1">
                            {outros.map((c) => (
                                <li key={c.id}>
                                    <button type="button" onClick={() => setJanela(c)} aria-label={`Abrir contrato de ${c.destino || "passeio sem destino"}`} className={cn("flex min-h-11 w-full items-center gap-2 rounded-[12px] px-1.5 py-1 text-left transition-colors hover:bg-[#F6F1E7] dark:hover:bg-[#2d3347]", FOCO)}>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13.5px] font-semibold text-[#171614] dark:text-white">{c.destino || "Sem destino"}</span>
                                            <span className={cn(TEXTO_MUDO, "block")}>{dataCurta(c.dataPasseio, hoje)}{c.valorTotal !== null && `, ${formatarMoedaBR(c.valorTotal).replace(/,00$/, "")}`}</span>
                                        </span>
                                        <span className="shrink-0 rounded-full bg-[#EFE8DB] px-2.5 py-1 text-[12px] font-semibold text-[#171614] dark:bg-[#2d3347] dark:text-white">{ROTULO_STATUS[c.status]}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </Bloco>
            )}

            {janela && (
                <ContratoJanela
                    leadId={leadId}
                    nome={nome}
                    contrato={janela === "novo" ? null : janela}
                    onSalvo={trocar}
                    onApagado={(id) => setLista((l) => (Array.isArray(l) ? l.filter((c) => c.id !== id) : l))}
                    onFechar={() => setJanela(null)}
                    onAviso={onAviso}
                />
            )}
        </>
    );
}

function Followup({ ficha, nome }: { ficha: Ficha; nome: string }) {
    const { form } = ficha;
    const [prazo, setPrazo] = useState<{ dias: string; hora: string } | null>(null);
    const [confirmando, setConfirmando] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const agora = new Date();
    const s = situacaoFollowup(form, agora);
    const desde = form.ultimoPasseio ? diasDesdeOPasseio(form.ultimoPasseio, agora) : null;
    const dias = Number(prazo?.dias);
    // 45 é o que o banco põe em todo lead novo, e ali quer dizer "sem prazo próprio".
    const igualAoDeFabrica = dias === FORM_VAZIO.followupDias && form.followupGeralDias !== dias;
    const valido = Number.isInteger(dias) && dias >= 1 && dias <= 365 && !!prazo?.hora && !igualAoDeFabrica;

    async function salvarPrazo(e: React.FormEvent) {
        e.preventDefault();
        if (!prazo || !valido) return;
        setSalvando(true);
        const ok = await ficha.gravar({ followupDias: dias, followupHora: prazo.hora }, { desfazer: true });
        setSalvando(false);
        if (ok) setPrazo(null);
    }

    return (
        <Bloco
            titulo="Follow-up automático"
            acao={<Switch aria-label="Follow-up automático" checked={form.followupAtivo} onCheckedChange={(v) => { setPrazo(null); setConfirmando(false); void ficha.gravar({ followupAtivo: v }, { desfazer: true }); }} className="data-[state=checked]:bg-[#171614] data-[state=unchecked]:bg-[#C9BFAD] dark:data-[state=checked]:bg-[#FF6B2C] dark:data-[state=unchecked]:bg-[#64748b]" />}
        >
            <p className={TEXTO_MUDO}>
                {!form.followupAtivo ? "Desligado: nada é enviado sozinho."
                    : s.tipo === "sem-passeio" ? "Falta a data: registre o passeio em “Passeios anteriores”, aqui embaixo."
                    : s.tipo === "enviado" ? <>Enviado em <b className={forte}>{quando(s.em)}</b>.</>
                    : s.tipo === "desligado-geral" ? <>Não sai: a mensagem está desligada para todas as escolas, em <Link href="/modelos" className={cn(forte, "underline underline-offset-2")}>Modelos</Link>.</>
                    : s.tipo === "pulado" ? <>Não sai: alguém pulou o envio deste passeio, em <Link href="/modelos" className={cn(forte, "underline underline-offset-2")}>Modelos</Link>.</>
                    : s.tipo === "perdido" ? <>O prazo passou em <b className={forte}>{dataBr(s.dia)}</b> e o envio automático não alcança mais. Envie agora ou mude o prazo.</>
                    : <>Envia em <b className={forte}>{dataCurta(s.dia, diaEmSaoPaulo(agora))}, às {form.followupHora}</b>, {form.followupDias} {form.followupDias === 1 ? "dia" : "dias"} após o passeio.{desde !== null && desde <= 0 && " No dia seguinte ao passeio vai o pedido de avaliação."}</>}
            </p>
            {form.followupAtivo && (prazo ? (
                <form onSubmit={salvarPrazo} className="mt-2.5 rounded-[14px] bg-[#F6F1E7] p-3 dark:bg-[#141c2c]">
                    <div className="flex gap-2">
                        <label className="min-w-0 flex-1 text-[12px] text-[#676057] dark:text-[#94a3b8]">
                            Dias após o passeio
                            <input autoFocus inputMode="numeric" value={prazo.dias} onChange={(e) => setPrazo({ ...prazo, dias: e.target.value.replace(/\D/g, "").slice(0, 3) })} className={cn(CAMPO_FICHA, "mt-1 h-10 bg-white font-semibold tabular-nums dark:bg-[#1e2536]")} />
                        </label>
                        <label className="min-w-0 flex-1 text-[12px] text-[#676057] dark:text-[#94a3b8]">
                            Horário
                            <select value={prazo.hora} onChange={(e) => setPrazo({ ...prazo, hora: e.target.value })} className={cn(CAMPO_FICHA, "mt-1 h-10 bg-white font-semibold tabular-nums dark:bg-[#1e2536] dark:[color-scheme:dark]")}>
                                {/* O CRM só manda nestas horas: outra ficaria esperando para sempre. */}
                                {[...new Set([...HORAS_DO_ENVIO, prazo.hora])].sort().map((h) => <option key={h} value={h}>{h}</option>)}
                            </select>
                        </label>
                    </div>
                    {!valido && <p role="alert" className="mt-1.5 text-[12px] font-medium text-[#B3261E] dark:text-[#FFB4AB]">{igualAoDeFabrica ? `45 dias aqui quer dizer “sem prazo próprio”, e vale o geral de Modelos: ${form.followupGeralDias} dias.` : "De 1 a 365 dias."}</p>}
                    <div className="mt-2.5 flex flex-wrap gap-2">
                        <button type="button" onClick={() => setPrazo(null)} className={BOTAO}>Cancelar</button>
                        <button type="submit" disabled={!valido || salvando} className={BOTAO_FORTE}>{salvando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Salvar prazo</button>
                    </div>
                </form>
            ) : confirmando ? (
                <Confirmar
                    sim="Enviar agora"
                    pergunta={<>Mandar {desde !== null && desde <= form.avaliacaoDias ? "o pedido de avaliação" : "o follow-up"} para <b>{nome}</b> no WhatsApp? Sai na hora.</>}
                    onNao={() => setConfirmando(false)}
                    onSim={async () => { await ficha.enviarFollowup(); setConfirmando(false); }}
                />
            ) : (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {s.tipo === "enviado"
                        ? <button type="button" onClick={() => void ficha.gravar({ followupAtivo: false }, { desfazer: true })} className={BOTAO}>Zerar e desligar</button>
                        : <button type="button" onClick={() => setPrazo({ dias: String(form.followupDias), hora: form.followupHora })} className={BOTAO}>Mudar prazo</button>}
                    {/* Antes do passeio não há o que perguntar ao cliente. */}
                    {desde !== null && desde >= 0 && <button type="button" onClick={() => setConfirmando(true)} className={BOTAO}>Enviar agora</button>}
                </div>
            ))}
        </Bloco>
    );
}

function Fotos({ ficha, nome, semNome }: { ficha: Ficha; nome: string; semNome: boolean }) {
    const [link, setLink] = useState("");
    const [passo, setPasso] = useState<"escrever" | "confirmar" | "link-ruim">("escrever");
    const { posPasseioEnviado, posPasseioEnviadoEm } = ficha.form;

    return (
        <Bloco titulo="Fotos do pós-passeio">
            {posPasseioEnviado ? (
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
                    <p className={TEXTO_MUDO}>Enviadas em <b className={forte}>{quando(posPasseioEnviadoEm)}</b>.</p>
                    <button type="button" onClick={() => void ficha.recomecarFotos()} className={BOTAO}>Enviar outras</button>
                </div>
            ) : passo === "confirmar" ? (
                <Confirmar
                    sim="Enviar as fotos"
                    pergunta={<>Mandar o link das fotos para <b>{nome}</b> no WhatsApp?</>}
                    onNao={() => setPasso("escrever")}
                    onSim={async () => { if (await ficha.enviarFotos(link)) setLink(""); setPasso("escrever"); }}
                />
            ) : (
                <>
                    <form className="mt-1.5 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); setPasso(/^https?:\/\/[^\s/]+\.\S+$/i.test(linkCompleto(link)) ? "confirmar" : "link-ruim"); }}>
                        <input type="text" inputMode="url" value={link} onChange={(e) => { setLink(e.target.value); setPasso("escrever"); }} aria-label="Link do álbum" placeholder="Cole o link do álbum" aria-invalid={passo === "link-ruim" || undefined} className={cn(CAMPO_FICHA, "h-9 min-w-0 flex-1 [@media(hover:none)]:h-10")} />
                        <button type="submit" disabled={!link.trim() || semNome} aria-label="Enviar o link das fotos" className={BOTAO}>Enviar</button>
                    </form>
                    {passo === "link-ruim" && <p role="alert" className="mt-1.5 text-[12px] font-medium text-[#B3261E] dark:text-[#FFB4AB]">Isso não parece um link. Copie o endereço do álbum inteiro.</p>}
                    {semNome && <p className={cn(TEXTO_MUDO, "mt-1.5")}>A mensagem usa o nome do lead: preencha em Dados antes de enviar.</p>}
                </>
            )}
        </Bloco>
    );
}

function Agenda({ ficha, carregando, telefone }: { ficha: Ficha; carregando: boolean; telefone: string }) {
    const [apagando, setApagando] = useState<string | null>(null);
    return (
        <Bloco titulo="Agenda" acao={<Link href={`/agenda?agendar=${encodeURIComponent(telefone)}`} aria-label="Marcar na Agenda" title="Marcar na Agenda" className={ICONE}><Plus className="h-4 w-4" /></Link>}>
            {carregando ? (
                <p className={TEXTO_MUDO} role="status">Buscando no Google Agenda…</p>
            ) : ficha.agenda.length === 0 ? (
                <p className={TEXTO_MUDO}>Nada marcado com o nome deste lead.</p>
            ) : (
                <ul className="mt-1 space-y-1.5">
                    {ficha.agenda.map((a) => {
                        const id = a.extendedProps.googleEventId;
                        // Evento de dia inteiro vem só com a data: sem o horário, o fuso jogava para a véspera.
                        const diaTodo = a.start.length === 10;
                        const ini = new Date(diaTodo ? `${a.start}T12:00:00` : a.start), fim = new Date(a.end);
                        const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                        const semana = ini.toLocaleDateString("pt-BR", { weekday: "long" });
                        return (
                            <li key={a.id}>
                                <div className="flex items-center gap-2.5">
                                    <div aria-hidden className="h-[42px] w-[42px] shrink-0 rounded-[12px] bg-[#F6F1E7] pt-1 text-center text-[#171614] dark:bg-[#141c2c] dark:text-white">
                                        <div className="text-[14px] font-bold leading-[17px]">{ini.getDate()}</div>
                                        <div className="text-[12px] leading-[14px] text-[#676057] dark:text-[#94a3b8]">{ini.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")}</div>
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[13.5px] font-semibold text-[#171614] dark:text-white" title={a.title}>{a.title}</p>
                                        <p className={cn(TEXTO_MUDO, "truncate")}>{semana[0].toUpperCase() + semana.slice(1)}, {diaTodo ? "dia todo" : `${hora(ini)} às ${hora(fim)}`}{a.extendedProps.status && a.extendedProps.status !== "confirmado" && `, ${a.extendedProps.status}`}</p>
                                    </div>
                                    <Link href={`/agenda?eventId=${id}`} aria-label={`Ver na Agenda: ${a.title}`} title="Ver na Agenda" className={cn(ICONE, "-mr-1")}><ExternalLink className="h-4 w-4" /></Link>
                                    <button type="button" onClick={() => setApagando(id)} aria-label={`Apagar da Agenda: ${a.title}`} title="Apagar" className={ICONE}><Trash2 className="h-4 w-4" /></button>
                                </div>
                                {apagando === id && <Confirmar perigo sim="Apagar da Agenda" pergunta={<>Apagar <b>{a.title}</b>? Some também do Google Agenda.</>} onNao={() => setApagando(null)} onSim={async () => { if (await ficha.apagarAgendamento(id)) setApagando(null); }} />}
                            </li>
                        );
                    })}
                </ul>
            )}
        </Bloco>
    );
}

const A_VISTA = 4;
function Anteriores({ ficha }: { ficha: Ficha }) {
    const [novo, setNovo] = useState<{ destino: string; data: string } | null>(null);
    const [apagando, setApagando] = useState<string | null>(null);
    const [todos, setTodos] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const lista = todos ? ficha.passeios : ficha.passeios.slice(0, A_VISTA);

    async function salvar(e: React.FormEvent) {
        e.preventDefault();
        if (!novo || !novo.destino.trim() || !novo.data) return;
        setSalvando(true);
        const ok = await ficha.registrarPasseio(novo.destino.trim(), novo.data);
        setSalvando(false);
        if (ok) setNovo(null);
    }

    return (
        <Bloco titulo="Passeios anteriores" acao={!novo && <button type="button" onClick={() => setNovo({ destino: "", data: "" })} aria-label="Registrar passeio" title="Registrar passeio" className={ICONE}><Plus className="h-4 w-4" /></button>}>
            {novo && (
                <form onSubmit={salvar} className="my-1.5 space-y-2 rounded-[14px] bg-[#F6F1E7] p-3 dark:bg-[#141c2c]">
                    <input autoFocus maxLength={200} value={novo.destino} onChange={(e) => setNovo({ ...novo, destino: e.target.value })} aria-label="Destino" placeholder="Destino" className={cn(CAMPO_FICHA, "h-10 bg-white dark:bg-[#1e2536]")} />
                    <input type="date" value={novo.data} onChange={(e) => setNovo({ ...novo, data: e.target.value })} aria-label="Data do passeio" className={cn(CAMPO_FICHA, "h-10 min-w-0 appearance-none bg-white dark:bg-[#1e2536] dark:[color-scheme:dark]")} />
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setNovo(null)} className={BOTAO}>Cancelar</button>
                        <button type="submit" disabled={!novo.destino.trim() || !novo.data || salvando} className={BOTAO_FORTE}>{salvando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Registrar</button>
                    </div>
                </form>
            )}
            {ficha.passeios.length === 0 && !novo && <p className={TEXTO_MUDO}>Nenhum registrado. A data do último passeio conta o prazo do follow-up.</p>}
            <ul>
                {lista.map((p) => (
                    <li key={p.id}>
                        <div className="flex min-h-9 items-center gap-2">
                            <span className="min-w-0 flex-1 truncate text-[13.5px] text-[#171614] dark:text-white" title={p.destino}>{p.destino}</span>
                            <span className={cn(TEXTO_MUDO, "shrink-0 tabular-nums")}>{dataCurta(p.dataPaseio, "")}</span>
                            <button type="button" onClick={() => setApagando(p.id)} aria-label={`Apagar o passeio ${p.destino}`} title="Apagar" className={cn(ICONE, "-mr-1.5")}><Trash2 className="h-4 w-4" /></button>
                        </div>
                        {apagando === p.id && <div className="pb-2"><Confirmar perigo sim="Apagar o passeio" pergunta={<>Apagar <b>{p.destino}</b> do histórico?</>} onNao={() => setApagando(null)} onSim={async () => { if (await ficha.apagarPasseio(p.id)) setApagando(null); }} /></div>}
                    </li>
                ))}
            </ul>
            {ficha.passeios.length > A_VISTA && <button type="button" onClick={() => setTodos((v) => !v)} className={cn(BOTAO, "mt-1.5")}>{todos ? "Ver menos" : `Ver todos (${ficha.passeios.length})`}</button>}
        </Bloco>
    );
}
