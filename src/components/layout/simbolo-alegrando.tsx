/** Símbolo da Alegrando em vetor. A roda segue a cor do texto; o "A" é sempre laranja. */
export function SimboloAlegrando({ className }: { className?: string }) {
    return (
        <svg viewBox="1 4 344 344" className={className} aria-hidden="true">
            <path d="M97.8 282.4A142 142 0 1 1 248.2 282.4" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
            <g fill="currentColor">
                <rect x="152" y="9" width="42" height="22" rx="11" />
                <rect x="252.4" y="50.6" width="42" height="22" rx="11" />
                <rect x="294" y="151" width="42" height="22" rx="11" />
                <rect x="252.4" y="251.4" width="42" height="22" rx="11" />
                <rect x="51.6" y="251.4" width="42" height="22" rx="11" />
                <rect x="10" y="151" width="42" height="22" rx="11" />
                <rect x="51.6" y="50.6" width="42" height="22" rx="11" />
            </g>
            <path fill="#FF6B2C" fillRule="evenodd" d="M171 142 281 334H61ZM171 214 125 294H217Z" />
        </svg>
    );
}
