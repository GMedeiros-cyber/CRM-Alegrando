"use client";

import { useState } from "react";
import { Smile } from "lucide-react";
import { ToolbarPopover } from "@/components/emails/toolbar-popover";

export const EMOJI_CATEGORIES: { label: string; emojis: string[] }[] = [
    {
        label: "Rostos",
        emojis: ["😀", "😂", "🤣", "😊", "😍", "🥰", "😘", "😜", "🤔", "😎", "🥳", "😢", "😭", "😡", "🤯", "😱", "🥺", "😴", "🤗", "🙄"],
    },
    {
        label: "Gestos",
        emojis: ["👍", "👎", "👏", "🙌", "🤝", "💪", "🙏", "✌️", "🤞", "👋", "🤙", "👀", "💅", "🫶", "❤️", "🔥", "⭐", "✨", "💯", "🎉"],
    },
    {
        label: "Objetos",
        emojis: ["📱", "💻", "📧", "📦", "🎁", "🏠", "🚗", "✈️", "⏰", "📅", "💰", "🛒", "📝", "📌", "🔔", "🎯", "🏆", "💡", "🔑", "📷"],
    },
    {
        label: "Símbolos",
        emojis: ["✅", "❌", "⚠️", "ℹ️", "❓", "❗", "➡️", "⬅️", "🔄", "➕", "➖", "🟢", "🔴", "🟡", "⚡", "🌟", "💫", "🎶", "💬", "🔗"],
    },
];

interface EmojiPickerInputProps {
    onEmojiSelect: (emoji: string) => void;
    triggerClassName: string;
}

export function EmojiPickerInput({ onEmojiSelect, triggerClassName }: EmojiPickerInputProps) {
    // Âncora em state: o painel precisa dela no render.
    const [botao, setBotao] = useState<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);

    return (
        <>
            <button ref={setBotao} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)} aria-expanded={open} className={triggerClassName} title="Emoji" aria-label="Emoji">
                <Smile className="h-[18px] w-[18px]" />
            </button>
            {/* No body: dentro do editor, que corta o que passa da borda, só aparecia um pedaço. */}
            {open && (
                <ToolbarPopover anchor={botao} onClose={() => setOpen(false)} className="w-[300px] max-w-[calc(100vw-24px)] p-2">
                    {EMOJI_CATEGORIES.map((cat) => (
                        <div key={cat.label} className="mb-2">
                            <p className="mb-1 px-1 text-[12px] font-semibold text-[#676057] dark:text-[#94a3b8]">{cat.label}</p>
                            <div className="flex flex-wrap">
                                {cat.emojis.map((emoji) => (
                                    <button key={emoji} type="button" aria-label={emoji} onClick={() => { onEmojiSelect(emoji); setOpen(false); }} className="flex h-10 w-10 items-center justify-center rounded-[10px] text-lg hover:bg-[#F6F1E7] dark:hover:bg-[#2d3347]">{emoji}</button>
                                ))}
                            </div>
                        </div>
                    ))}
                </ToolbarPopover>
            )}
        </>
    );
}
