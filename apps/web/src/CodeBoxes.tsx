import { useId, useRef, useState } from "react";

export const CODE_LEN = 5;
export const PAIR_LEN = 6;

/** Cases du code ; un code collé en entier est réparti, insensible à la casse et aux espaces (ROOM-02).
 *  Les cases se compressent sur petit écran (6 chiffres tiennent à 320 px) mais restent ≥ 44 px de haut. */
export function CodeBoxes({ onComplete, onChange, length = CODE_LEN, numeric = false, label, describedBy, invalid, initial, start }: {
  onComplete: (code: string) => void; onChange?: (code: string) => void; length?: number; numeric?: boolean;
  label?: string; describedBy?: string; invalid?: boolean; initial?: string; start?: boolean;
}) {
  const [chars, setChars] = useState<string[]>(() => Array.from({ length }, (_, i) => (initial ?? "").toUpperCase()[i] ?? ""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const gid = useId();
  const set = (i: number, v: string) => {
    const next = [...chars];
    const strip = (x: string) => x.replace(/\s+/g, "").toUpperCase().replace(numeric ? /\D/g : /[^A-Z0-9]/g, "");
    let clean = strip(v);
    // Case déjà remplie et on tape un caractère de plus : on garde seulement le nouveau.
    if (clean.length === 2 && chars[i] && v.length === 2) clean = strip(v.toUpperCase().replace(chars[i]!, "")) || clean.slice(-1);
    // Code collé en entier : il remplit tout depuis la première case, quelle que soit la case active.
    const start = clean.length >= length ? 0 : i;
    if (clean.length > 1) clean.slice(0, length).split("").forEach((c, k) => { if (start + k < length) next[start + k] = c; });
    else next[i] = clean;
    setChars(next);
    onChange?.(next.join(""));
    const first = next.findIndex((c) => !c);
    if (first === -1) onComplete(next.join(""));
    else refs.current[first]?.focus();
  };
  return (
    <div role="group" aria-labelledby={label ? `${gid}-l` : undefined} aria-describedby={describedBy} className={`flex w-full max-w-[26rem] gap-1.5 sm:gap-2.5 ${start ? "justify-center sm:justify-start sm:self-start" : "justify-center self-center"}`}>
      {label && <span id={`${gid}-l`} className="sr-only">{label}</span>}
      {chars.map((c, i) => (
        <input key={i} ref={(el) => { refs.current[i] = el; }} value={c} type="text" inputMode={numeric ? "numeric" : "text"} pattern={numeric ? "[0-9]*" : undefined}
          autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          aria-label={`Caractère ${i + 1} sur ${length}`} aria-invalid={invalid || undefined}
          onChange={(e) => set(i, e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !c && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); refs.current[i - 1]?.focus(); }
            else if (e.key === "ArrowRight" && i < length - 1) { e.preventDefault(); refs.current[i + 1]?.focus(); }
          }}
          className="field h-[4.5rem] min-w-0 max-w-16 flex-1 px-0 text-center font-display text-3xl font-extrabold uppercase sm:h-[5.25rem] sm:text-[2.375rem]" />
      ))}
    </div>
  );
}
