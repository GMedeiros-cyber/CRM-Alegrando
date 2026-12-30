const CORES = ["#FF6B2C", "#8FA8EE", "#E9C46A", "#9AD4B4", "#171614"];

/** Comemora uma excursão confirmada. Só `transform` e `opacity`: não pesa no PC da equipe. */
export function confete(x: number, y: number) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (let i = 0; i < 44; i++) {
        const p = document.createElement("i");
        p.setAttribute("aria-hidden", "true");
        p.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:9px;height:14px;border-radius:3px;z-index:80;pointer-events:none;background:${CORES[i % CORES.length]}`;
        document.body.append(p);
        const a = Math.random() * Math.PI * 2, r = 90 + Math.random() * 190, cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        p.animate([
            { transform: "none", opacity: 1 },
            { transform: `translate(${cx}px,${cy - 90}px) rotate(${r * 2}deg)`, opacity: 1, offset: 0.55 },
            { transform: `translate(${cx * 1.2}px,${cy + 190}px) rotate(${r * 4}deg)`, opacity: 0 },
        ], { duration: 1300 + Math.random() * 500, easing: "cubic-bezier(.15,.7,.4,1)" }).onfinish = () => p.remove();
    }
}
