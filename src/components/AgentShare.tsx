import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CHATBOT_LINE, SKILL_MARKDOWN, copyText, downloadSkill } from '../lib/agentShare';

type Copied = 'line' | 'skill' | null;

export default function AgentShare() {
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<Copied>(null);
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState({ top: 0, right: 0 });

  useEffect(() => {
    if (!open) return;
    const sync = () => {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(420, window.innerWidth - 24);
      let right = window.innerWidth - rect.right;
      if (right < 12) right = 12;
      if (window.innerWidth - right - width < 12) right = window.innerWidth - width - 12;
      setPos({ top: rect.bottom + 8, right });
    };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async (kind: Exclude<Copied, null>, text: string) => {
    const ok = await copyText(text);
    setFailed(!ok);
    setCopied(ok ? kind : null);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={'chatbot-toggle' + (open ? ' on' : '')}
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-label="Copy chatbot instructions"
        title="Copy instructions for a chatbot"
        onClick={() => {
          setOpen(value => !value);
          setFailed(false);
        }}
      >
        <span className="cb-mark" aria-hidden="true" />
        <span className="cb-label">Chatbot</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className="chatbot-panel"
            role="dialog"
            aria-label="Share with a chatbot"
            style={{ top: pos.top, right: pos.right }}
          >
            <p className="chatbot-lead">Paste this into a chatbot:</p>
            <p className="chatbot-line">{CHATBOT_LINE}</p>
            <div className="chatbot-actions">
              <button type="button" className="chatbot-copy" onClick={() => copy('line', CHATBOT_LINE)}>
                {copied === 'line' ? 'Copied' : 'Copy for chatbot'}
              </button>
            </div>
            <p className="chatbot-optional">Optional: add it as a skill</p>
            <div className="chatbot-actions">
              <button type="button" onClick={() => copy('skill', SKILL_MARKDOWN)}>
                {copied === 'skill' ? 'Copied' : 'Copy skill'}
              </button>
              <button type="button" onClick={downloadSkill}>
                Download SKILL.md
              </button>
            </div>
            {failed && <p className="chatbot-fail">Copy failed. Select the text above and copy it yourself.</p>}
          </div>,
          document.body,
        )}
    </>
  );
}
