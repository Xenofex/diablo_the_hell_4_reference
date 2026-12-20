/** Availability rules rendered as pills: amber = required trait, dashed = "not …", blue = game changer/mode */
export default function Pills({ avail }: { avail: string }) {
  if (!avail) return null;
  return (
    <span className="pills">
      {avail
        .split('; ')
        .filter(Boolean)
        .map((part, i) => {
          const neg = /^not /.test(part);
          let cls = 'pill';
          if (/trait/.test(part)) cls += neg ? ' neg' : ' req';
          else if (/game changer|mode|single-player|multiplayer|subclass|class/.test(part)) cls += neg ? ' neg' : ' gc';
          else if (neg) cls += ' neg';
          return (
            <span key={i} className={cls}>
              {part}
            </span>
          );
        })}
    </span>
  );
}
