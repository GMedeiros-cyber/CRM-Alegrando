"use client";

import { memo } from "react";
import type { RefObject } from "react";
import { FileText, Pencil, X } from "lucide-react";
import type { EditState } from "./image-editor";

/**
 * Item da bandeja de anexos do chat.
 *
 * É união discriminada porque o arquivo do Drive chega **sem `File`**: o
 * `attachDriveFile` já o republicou no R2, então o que existe é `path` + `url`.
 * Forçar um `File` ali significaria baixar e re-subir o mesmo arquivo.
 *
 * - `local`  → veio do clipe, do Ctrl+V ou do editor. Sobe no envio.
 * - `remote` → já está no R2, no prefixo `chat-<canal>/<telefone>/`. Só envia.
 */
export type AttachmentBase = {
    id: string;
    caption: string;
    preview: string | null;
};

export type LocalAttachment = AttachmentBase & {
    kind: "local";
    file: File;
    /** Arquivo antes de qualquer edição — permite reabrir o editor sem degradar. */
    original?: File;
    edits?: EditState | null;
};

export type RemoteAttachment = AttachmentBase & {
    kind: "remote";
    path: string;
    url: string;
    name: string;
    mime: string;
    size: number;
};

export type ChatAttachment = LocalAttachment | RemoteAttachment;

/** Nome e mime sem repetir o discriminante em cada uso. */
export const nomeDe = (a: ChatAttachment) => (a.kind === "local" ? a.file.name : a.name);
export const mimeDe = (a: ChatAttachment) => (a.kind === "local" ? a.file.type : a.mime);
export const ehImagem = (a: ChatAttachment) => mimeDe(a).startsWith("image/");
export const ehVideo = (a: ChatAttachment) => mimeDe(a).startsWith("video/");

interface AttachmentPreviewProps {
    attachments: ChatAttachment[];
    firstCaptionRef: RefObject<HTMLTextAreaElement | null>;
    onRemove: (id: string) => void;
    onCaptionChange: (id: string, caption: string) => void;
    onSend: () => void;
    /** Abre o editor de imagem. Só aparece em item de imagem. */
    onEdit: (id: string) => void;
}

const AttachmentPreviewInner = function AttachmentPreview({
    attachments,
    firstCaptionRef,
    onRemove,
    onCaptionChange,
    onSend,
    onEdit,
}: AttachmentPreviewProps) {
    return (
        <div className="mb-2 rounded-[20px] bg-[#F6F1E7] p-3 dark:bg-[#0f1829]">
            <div className="flex gap-2 overflow-x-auto pb-1">
                {attachments.map((att, idx) => (
                    <div key={att.id}
                        className="group/att relative shrink-0 w-52 rounded-[16px] bg-white dark:bg-[#1e2536] overflow-hidden flex flex-col">
                        <button
                            onClick={() => onRemove(att.id)}
                            title="Tirar"
                            aria-label={`Tirar ${nomeDe(att)}`}
                            className="absolute top-1.5 right-1.5 z-10 w-8 h-8 rounded-lg bg-[#171614]/60 text-white flex items-center justify-center outline-none hover:bg-[#171614] focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] transition-colors">
                            <X className="w-4 h-4" />
                        </button>

                        {/* Lápis escondido só onde existe hover. Pela largura (`md:`) ele
                            sumia no tablet, que é largo e não tem mouse. */}
                        {ehImagem(att) && (
                            <button
                                onClick={() => onEdit(att.id)}
                                title="Editar imagem"
                                aria-label={`Editar ${nomeDe(att)}`}
                                className="absolute top-1.5 left-1.5 z-10 w-8 h-8 rounded-lg bg-[#171614]/60 text-white flex items-center justify-center
                                           outline-none focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-[#6D8BD9] [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/att:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100
                                           hover:bg-[#171614] transition-opacity">
                                <Pencil className="w-4 h-4" />
                            </button>
                        )}

                        {att.preview && ehImagem(att) ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={att.preview} alt={nomeDe(att)}
                                className="w-full h-28 object-cover" />
                        ) : att.preview && ehVideo(att) ? (
                            <video src={att.preview} muted
                                className="w-full h-28 object-cover" />
                        ) : (
                            <div className="w-full h-28 flex flex-col items-center justify-center gap-1.5 bg-[#EFE8DB] dark:bg-[#2d3347]">
                                <FileText className="w-7 h-7 text-[#171614] dark:text-white" />
                                <p className="text-[12px] font-semibold text-[#171614] dark:text-white px-3 text-center truncate w-full">{nomeDe(att)}</p>
                            </div>
                        )}
                        <textarea
                            ref={idx === 0 ? firstCaptionRef : undefined}
                            rows={2}
                            value={att.caption}
                            onChange={(e) => {
                                const el = e.currentTarget;
                                el.style.height = "auto";
                                el.style.height = el.scrollHeight + "px";
                                onCaptionChange(att.id, e.target.value);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    onSend();
                                }
                            }}
                            placeholder="Legenda"
                            aria-label={`Legenda de ${nomeDe(att)}`}
                            className="w-full px-3 py-2 text-[13px] bg-transparent text-[#171614] dark:text-white placeholder:text-[#676057] dark:placeholder:text-[#94a3b8] outline-none resize-none leading-relaxed [@media(hover:none)]:text-[16px]" />
                    </div>
                ))}
            </div>
            <p className="text-[12px] text-[#676057] dark:text-[#94a3b8] mt-1 px-1">
                {attachments.length} arquivo{attachments.length !== 1 ? "s" : ""}, Enter na legenda também envia
            </p>
        </div>
    );
};

export const AttachmentPreview = memo(AttachmentPreviewInner);
