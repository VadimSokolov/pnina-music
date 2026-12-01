// Utility helpers: safe HTML, Markdown-lite rendering, dates, confetti, toasts

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineMarkdown(line) {
  let s = escapeHtml(line);
  // Bold (**text**)
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Italic (*text*)
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return s;
}

/**
 * Render dataset markdown (paragraphs, bullet lists starting with "- ", **bold**, *italic*)
 */
export function renderMarkdown(text = '') {
  if (!text) return '';
  const blocks = String(text).trim().split(/\n\s*\n/);
  return blocks
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return '';
      const hasList = lines.some((l) => l.startsWith('- '));
      if (!hasList) {
        return `<p>${lines.map(renderInlineMarkdown).join(' ')}</p>`;
      }
      // Mixed intro line + list items
      let html = '';
      let inList = false;
      for (const line of lines) {
        if (line.startsWith('- ')) {
          if (!inList) {
            html += '<ul>';
            inList = true;
          }
          html += `<li>${renderInlineMarkdown(line.slice(2))}</li>`;
        } else {
          if (inList) {
            html += '</ul>';
            inList = false;
          }
          html += `<p>${renderInlineMarkdown(line)}</p>`;
        }
      }
      if (inList) html += '</ul>';
      return html;
    })
    .join('');
}

export function stripMarkdown(text = '') {
  return String(text)
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^- /gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitStoryBites(lecture = '') {
  const raw = String(lecture).trim().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return raw.length ? raw : ['Ready to listen and explore this musical masterpiece!'];
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetween(keyA, keyB) {
  if (!keyA || !keyB) return 999;
  const a = new Date(`${keyA}T00:00:00`);
  const b = new Date(`${keyB}T00:00:00`);
  return Math.round((b - a) / 86400000);
}

/** Deterministic string hash for repeatable shuffles / daily picks */
export function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededShuffle(list, seedStr) {
  const arr = [...list];
  let seed = hashString(seedStr) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function showToast(message, variant = '') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  // Keep UI clean: show at most 2 crisp toasts at a time
  while (container.children.length >= 2) {
    container.firstElementChild?.remove();
  }
  const el = document.createElement('div');
  el.className = `toast ${variant}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 2400);
}

/* Lightweight celebratory Confetti burst */
let confettiAnimId = null;

export function launchConfetti(durationMs = 2400) {
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  ctx.scale(dpr, dpr);

  const colors = ['#58CC02', '#FFC800', '#1CB0F6', '#FF4B4B', '#CE82FF', '#FF9600'];
  const pieces = Array.from({ length: 85 }, () => ({
    x: window.innerWidth * (0.2 + Math.random() * 0.6),
    y: window.innerHeight * 0.35 + (Math.random() - 0.5) * 60,
    vx: (Math.random() - 0.5) * 12,
    vy: -6 - Math.random() * 10,
    size: 6 + Math.random() * 7,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.28,
    shape: Math.random() > 0.35 ? 'rect' : 'circle'
  }));

  if (confettiAnimId) cancelAnimationFrame(confettiAnimId);
  const start = performance.now();

  function tick(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const fade = elapsed > durationMs * 0.65
      ? Math.max(0, 1 - (elapsed - durationMs * 0.65) / (durationMs * 0.35))
      : 1;

    ctx.globalAlpha = fade;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.32; // gravity
      p.vx *= 0.99;
      p.rot += p.vrot;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    if (elapsed < durationMs) {
      confettiAnimId = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      confettiAnimId = null;
    }
  }

  confettiAnimId = requestAnimationFrame(tick);
}
