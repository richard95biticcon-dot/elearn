// Draws a completion certificate on a canvas and offers it as a PNG.

import { h, icon, toast } from './ui.js';
import { cap } from './narrator.js';

const W = 1600;
const H = 1130;

function fitText(ctx, text, maxWidth, size, font) {
  let s = size;
  do {
    ctx.font = font.replace('{s}', String(s));
    if (ctx.measureText(text).width <= maxWidth) break;
    s -= 4;
  } while (s > 24);
}

export function drawCertificate(canvas, { name, title, detail, rank, date }) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const display = '"Bricolage Grotesque", "Arial Narrow", sans-serif';
  const body = '"Atkinson Hyperlegible Next", system-ui, sans-serif';
  const mono = '"Atkinson Hyperlegible Mono", ui-monospace, monospace';
  ctx.fillStyle = '#f6f4ec';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#0e1a2b';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, W - 96, H - 96);
  ctx.lineWidth = 2;
  ctx.strokeRect(66, 66, W - 132, H - 132);

  ctx.fillStyle = '#0e1a2b';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 54px ${display}`;
  const brandA = 'Prompt';
  const wa = ctx.measureText(brandA).width;
  const wb = ctx.measureText('wright').width;
  ctx.fillStyle = '#ffd84a';
  ctx.fillRect(130 + wa + 2, 128, wb + 14, 62);
  ctx.fillStyle = '#0e1a2b';
  ctx.fillText(brandA, 130, 178);
  ctx.fillText('wright', 130 + wa + 8, 178);

  ctx.font = `600 26px ${mono}`;
  ctx.fillStyle = '#4a576d';
  ctx.fillText('CERTIFICATE OF COMPLETION', 130, 300);

  ctx.fillStyle = '#0e1a2b';
  const shown = name || 'Your name';
  fitText(ctx, shown, W - 260, 120, `800 {s}px ${display}`);
  ctx.fillText(shown, 126, 450);
  ctx.fillStyle = '#ffd84a';
  ctx.fillRect(130, 478, Math.min(W - 260, ctx.measureText(shown).width), 14);

  ctx.fillStyle = '#0e1a2b';
  ctx.font = `400 40px ${body}`;
  ctx.fillText('has completed', 130, 580);
  fitText(ctx, title, W - 260, 68, `750 {s}px ${display}`);
  ctx.fillText(title, 130, 670);
  ctx.font = `400 34px ${body}`;
  ctx.fillStyle = '#4a576d';
  ctx.fillText(detail, 130, 735);

  ctx.fillStyle = '#2242e8';
  ctx.fillRect(130, 840, 12, 130);
  ctx.fillStyle = '#0e1a2b';
  ctx.font = `600 24px ${mono}`;
  ctx.fillText('RANK EARNED', 170, 875);
  ctx.font = `800 62px ${display}`;
  ctx.fillText(rank, 168, 950);

  ctx.textAlign = 'right';
  ctx.font = `600 24px ${mono}`;
  ctx.fillStyle = '#4a576d';
  ctx.fillText('COMPLETED', W - 130, 875);
  ctx.fillStyle = '#0e1a2b';
  ctx.font = `700 40px ${body}`;
  ctx.fillText(date, W - 130, 940);
  ctx.textAlign = 'left';
}

// A button that saves the canvas as a PNG where the host allows it.
export function saveButton(canvas, filename) {
  const btn = h('button', { class: 'btn small', type: 'button', hidden: true }, icon('arrow', 16), 'Save as image');
  const inHost = Boolean(window.claude && typeof window.claude.use === 'function');
  const toBlob = () => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!inHost) {
    btn.hidden = false;
    btn.addEventListener('click', async () => {
      const blob = await toBlob();
      if (!blob) return toast('Could not create the image.');
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: filename });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    });
  } else {
    cap('downloads').then((downloads) => {
      if (!downloads) return;
      btn.hidden = false;
      btn.addEventListener('click', async () => {
        try {
          const blob = await toBlob();
          await downloads.save({ filename, data: blob });
        } catch {
          toast('The image was not saved.');
        }
      });
    });
  }
  return btn;
}
