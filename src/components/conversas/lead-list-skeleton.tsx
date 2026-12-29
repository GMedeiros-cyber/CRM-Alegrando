"use client";

/** Mostrado quando o filtro muda e a lista em cache seria a errada. Mesma geometria do card. */
export function LeadListSkeleton({ count = 7 }: { count?: number }) {
    return (
        <div className="flex flex-col gap-1.5" aria-busy="true" aria-live="polite">
            {Array.from({ length: count }).map((_, i) => (
                <div key={i} className="flex h-[88px] animate-pulse gap-3 rounded-[18px] bg-white p-3 dark:bg-[#1e2536]">
                    <div className="h-[42px] w-[42px] shrink-0 rounded-full bg-[#EFE8DB] dark:bg-[#2d3347]" />
                    <div className="flex-1 space-y-2 pt-1">
                        <div className="h-3 w-2/3 rounded bg-[#EFE8DB] dark:bg-[#2d3347]" />
                        <div className="h-3 w-full rounded bg-[#F6F1E7] dark:bg-[#2d3347]/60" />
                        <div className="h-2.5 w-1/2 rounded bg-[#F6F1E7] dark:bg-[#2d3347]/60" />
                    </div>
                </div>
            ))}
        </div>
    );
}
