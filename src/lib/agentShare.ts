import skillMarkdown from '../../SKILL.md?raw';

/** One line a chatbot user can paste so the model starts at the discovery file. */
export const CHATBOT_LINE =
  'For The Hell 4 questions, start at https://xenofex.github.io/diablo_the_hell_4_reference/llms.txt and follow the files it lists.';

export const SKILL_MARKDOWN = skillMarkdown;

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

export function downloadSkill() {
  const blob = new Blob([SKILL_MARKDOWN], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'SKILL.md';
  link.click();
  URL.revokeObjectURL(url);
}
