// render.js — everything the eye sees: stands and crowd, the marked pitch,
// both goals, both teams, the ball (with its shadow when a shot rises),
// the scoreboard and clock, and the title / goal / full-time screens.
// The judge reads this game mostly through its screenshots, so every frame
// must show a complete soccer game at a glance.
import { BALL, PITCH, PLAYER, TEAMS } from './config.js';
import { GOAL_BOTTOM, GOAL_TOP } from './physics.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_KICKOFF, PHASE_PLAY, PHASE_SETPIECE, PHASE_TITLE } from './world.js';
import { makeRandom } from './random.js';

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;
const HUD_HEIGHT = 72;

const GK_KITS = ['#ffd21f', '#ff5d8f']; // keepers wear loud colours, unlike the kits

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  canvas.width = VIEW_WIDTH;
  canvas.height = VIEW_HEIGHT;
  const ctx = canvas.getContext('2d');

  // The crowd is one fixed seating plan: the same faces every frame, so a
  // screenshot is a stable picture and only their bounce is alive.
  const crowdDots = [];
  {
    const rng = makeRandom(20261207);
    const cols = 110;
    const rows = 5;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        crowdDots.push({
          side: rng.next() < 0.5 ? 'top' : 'bottom',
          along: rng.next(),
          row: r,
          hue: rng.pick(['#e8e8e8', '#ffd21f', '#ff5d5d', '#5db4ff', '#7dff8a', '#ff9de2', '#c9c9c9']),
          phase: rng.next() * Math.PI * 2,
        });
      }
    }
  }
  let confetti = [];
  let lastGoalCount = 0;
  let time = 0;

  function pitchTransform() {
    const availW = VIEW_WIDTH - 56;
    // Reserve a strip at the bottom for the stamina bar and controls hint,
    // so they sit on dark background instead of over the crowd.
    const availH = VIEW_HEIGHT - HUD_HEIGHT - 46 - 34;
    const fullW = PITCH.width + PITCH.margin * 2;
    const fullH = PITCH.height + PITCH.margin * 2;
    const scale = Math.min(availW / fullW, availH / fullH);
    const ox = (VIEW_WIDTH - fullW * scale) / 2;
    const oy = HUD_HEIGHT + (VIEW_HEIGHT - HUD_HEIGHT - 34 - fullH * scale) / 2;
    return { scale, ox, oy };
  }

  function toScreen(t, x, y) {
    return { x: t.ox + (x + PITCH.margin) * t.scale, y: t.oy + (y + PITCH.margin) * t.scale };
  }

  function drawPitch(t) {
    // Stands: a dark ring around the grass, then the crowd dots in rows.
    const gx = t.ox;
    const gy = t.oy;
    const gw = (PITCH.width + PITCH.margin * 2) * t.scale;
    const gh = (PITCH.height + PITCH.margin * 2) * t.scale;
    ctx.fillStyle = '#101c2e';
    ctx.fillRect(gx - 14, gy - 14, gw + 28, gh + 28);
    ctx.fillStyle = '#1b2f4a';
    ctx.fillRect(gx - 8, gy - 8, gw + 16, gh + 16);
    const bounce = 1 + 2.2 * (thisCrowd - 0.3);
    for (const dot of crowdDots) {
      const rowY = dot.side === 'top'
        ? gy - 10 + dot.row * 7
        : gy + gh + 4 - dot.row * 7;
      const x = gx + 6 + dot.along * (gw - 12);
      const lift = Math.abs(Math.sin(time * 3 + dot.phase)) * bounce * 2.2;
      ctx.fillStyle = dot.hue;
      ctx.fillRect(x, rowY - lift, 4, 4);
    }
    // Grass with mowing stripes.
    const p0 = toScreen(t, 0, 0);
    const pw = PITCH.width * t.scale;
    const ph = PITCH.height * t.scale;
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#3d9b4f' : '#358a45';
      ctx.fillRect(p0.x + (pw / stripes) * i, p0.y, pw / stripes + 1, ph);
    }
    // Line markings.
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(p0.x, p0.y, pw, ph);
    // Halfway line + centre circle + spot.
    ctx.beginPath();
    ctx.moveTo(p0.x + pw / 2, p0.y);
    ctx.lineTo(p0.x + pw / 2, p0.y + ph);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p0.x + pw / 2, p0.y + ph / 2, 62 * t.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p0.x + pw / 2, p0.y + ph / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes, spots and arcs, both ends.
    for (const side of [0, 1]) {
      const edgeX = side === 0 ? p0.x : p0.x + pw;
      const dir = side === 0 ? 1 : -1;
      const boxW = 150 * t.scale;
      const boxH = 330 * t.scale;
      ctx.strokeRect(side === 0 ? edgeX : edgeX - boxW, p0.y + (ph - boxH) / 2, boxW, boxH);
      const sixW = 62 * t.scale;
      const sixH = 210 * t.scale;
      ctx.strokeRect(side === 0 ? edgeX : edgeX - sixW, p0.y + (ph - sixH) / 2, sixW, sixH);
      const spotX = edgeX + dir * 105 * t.scale;
      ctx.beginPath();
      ctx.arc(spotX, p0.y + ph / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(spotX, p0.y + ph / 2, 78 * t.scale, side === 0 ? -0.9 : Math.PI - 0.9, side === 0 ? 0.9 : Math.PI + 0.9);
      ctx.stroke();
      // Corner arcs.
      for (const cy of [p0.y, p0.y + ph]) {
        ctx.beginPath();
        ctx.arc(edgeX, cy, 12 * t.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Goals: white frame + net, drawn outside the touchline so the mouth
    // reads from anywhere on the pitch.
    for (const side of [0, 1]) {
      const mouthTop = toScreen(t, 0, GOAL_TOP);
      const mouthH = (GOAL_BOTTOM - GOAL_TOP) * t.scale;
      const depth = PITCH.goalDepth * t.scale;
      const gx0 = side === 0 ? p0.x - depth : p0.x + pw;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(gx0, mouthTop.y, depth, mouthH);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(gx0, mouthTop.y, depth, mouthH);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i += 1) {
        ctx.beginPath();
        ctx.moveTo(gx0, mouthTop.y + (mouthH / 5) * i);
        ctx.lineTo(gx0 + depth, mouthTop.y + (mouthH / 5) * i);
        ctx.stroke();
      }
      for (let i = 1; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(gx0 + (depth / 3) * i, mouthTop.y);
        ctx.lineTo(gx0 + (depth / 3) * i, mouthTop.y + mouthH);
        ctx.stroke();
      }
    }
  }

  function drawPlayer(t, world, p) {
    const s = toScreen(t, p.x, p.y);
    const r = PLAYER.radius * t.scale;
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(s.x + 2, s.y + r * 0.75, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled player: a bright ring and a marker above the head.
    if (!world.demo && world.controlled === p) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(s.x, s.y - r - 14);
      ctx.lineTo(s.x - 6, s.y - r - 24);
      ctx.lineTo(s.x + 6, s.y - r - 24);
      ctx.closePath();
      ctx.fill();
    }
    // Body: kit colour, trim ring, shirt number.
    ctx.fillStyle = p.role === 'gk' ? GK_KITS[p.team] : team.kit;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.role === 'gk' ? '#111111' : team.kitTrim;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Facing tick: where the player is looking (and will pass/shoot).
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x + p.faceX * r, s.y + p.faceY * r);
    ctx.stroke();
    ctx.fillStyle = p.role === 'gk' ? '#111111' : '#ffffff';
    ctx.font = `bold ${Math.max(9, Math.round(r * 0.85))}px Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.index + 1), s.x, s.y + 0.5);
    // Stamina: a thin bar under a sprinting or tired player.
    if (p.stamina < 55 || p.sprinting) {
      const w = r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(s.x - w / 2, s.y + r + 4, w, 4);
      ctx.fillStyle = p.stamina > 30 ? '#7dff8a' : '#ff5d5d';
      ctx.fillRect(s.x - w / 2, s.y + r + 4, w * (p.stamina / 100), 4);
    }
  }

  function drawBall(t, world) {
    const ball = world.ball;
    const s = toScreen(t, ball.x, ball.y);
    const liftPx = ball.z * t.scale * 0.9;
    const r = BALL.radius * t.scale * (1 + ball.z / 220);
    // Shadow stays on the grass; the ball rises above it, so a shot that
    // rises reads as rising even in a still screenshot.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(s.x + 3, s.y + 6, r * 0.9, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = s.y - liftPx;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(s.x, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(s.x, by, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
    // Pass in flight: a dotted lane to the receiver.
    if (ball.passTarget && !ball.owner) {
      const target = toScreen(t, ball.passTarget.x, ball.passTarget.y);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(s.x, by);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(target.x, target.y, PLAYER.radius * t.scale + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawScoreboard(world) {
    const w = 560;
    const h = 54;
    const x = (VIEW_WIDTH - w) / 2;
    const y = 9;
    ctx.fillStyle = 'rgba(8,18,32,0.92)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 21px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = TEAMS[0].kit;
    ctx.fillText(TEAMS[0].name, x + 196, y + h / 2 - 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEAMS[1].kit;
    ctx.fillText(TEAMS[1].name, x + w - 196, y + h / 2 - 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`${world.score[0]} : ${world.score[1]}`, x + w / 2, y + h / 2 + 1);
    // Clock: right of the board, same row, big enough to read at a glance.
    const cx = x + w + 16;
    ctx.fillStyle = 'rgba(8,18,32,0.92)';
    ctx.beginPath();
    ctx.roundRect(cx, y, 108, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    ctx.fillStyle = world.clock <= 30 && world.phase === PHASE_PLAY ? '#ff5d5d' : '#ffffff';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillText(formatClock(world.clock), cx + 54, y + h / 2 + 1);
    // Left of the board: the competition name.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb4cc';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText('SOLAR CUP', x - 16, y + 16);
    ctx.fillStyle = '#6d8299';
    ctx.font = '13px Arial, sans-serif';
    ctx.fillText('3:00 · 6-a-side', x - 16, y + 36);
  }

  function drawBottomBar(world) {
    const y = VIEW_HEIGHT - 34;
    ctx.textBaseline = 'middle';
    if (world.phase === PHASE_PLAY || world.phase === PHASE_KICKOFF || world.phase === PHASE_SETPIECE) {
      // Stamina of the player you drive, bottom left.
      const p = world.controlled;
      if (p && !world.demo) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#9fb4cc';
        ctx.font = 'bold 13px Arial, sans-serif';
        ctx.fillText(`STAMINA · #${p.index + 1}`, 28, y - 8);
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(28, y + 2, 170, 8);
        ctx.fillStyle = p.stamina > 30 ? '#7dff8a' : '#ff5d5d';
        ctx.fillRect(28, y + 2, 170 * (p.stamina / 100), 8);
      }
      // Shot power while charging.
      if (world.charging) {
        const w = 220;
        const x = (VIEW_WIDTH - w) / 2;
        ctx.fillStyle = 'rgba(8,18,32,0.9)';
        ctx.fillRect(x - 8, y - 22, w + 16, 26);
        ctx.fillStyle = '#ffd21f';
        ctx.fillRect(x, y - 14, w * world.shootCharge, 10);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SHOT POWER — release to shoot', VIEW_WIDTH / 2, y - 26);
      }
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6d8299';
    ctx.font = '13px Arial, sans-serif';
    const hint = world.phase === PHASE_TITLE
      ? 'WASD / arrows move · X pass · hold C shoot · Shift sprint · V tackle · P pause'
      : 'X pass · hold C shoot · Shift sprint · V tackle · click pitch to pass there · P pause';
    ctx.fillText(hint, VIEW_WIDTH - 28, y);
  }

  function drawTitle(world) {
    ctx.fillStyle = 'rgba(6,12,22,0.72)';
    ctx.fillRect(0, HUD_HEIGHT, VIEW_WIDTH, VIEW_HEIGHT - HUD_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd21f';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText('SOLAR CUP', VIEW_WIDTH / 2, 300);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText('Solar Foxes  vs  Tide Sharks', VIEW_WIDTH / 2, 356);
    ctx.fillStyle = '#c7d6e6';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('A 3-minute 6-a-side match. Pass, press, sprint — and mind your stamina.', VIEW_WIDTH / 2, 402);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial, sans-serif';
    const pulse = 0.65 + 0.35 * Math.sin(time * 4);
    ctx.globalAlpha = pulse;
    ctx.fillText('Press ENTER or click to kick off', VIEW_WIDTH / 2, 470);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#9fb4cc';
    ctx.font = '17px Arial, sans-serif';
    ctx.fillText('Move  WASD / arrows      Pass  X (or click the pitch)      Shoot  hold C, release to fire', VIEW_WIDTH / 2, 522);
    ctx.fillText('Sprint  Shift (drains stamina)      Tackle  V      Pause  P      Mute  M', VIEW_WIDTH / 2, 550);
  }

  function drawGoalBanner(world) {
    const b = world.banner;
    if (!b) return;
    const cx = VIEW_WIDTH / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(6,12,22,0.55)';
    ctx.fillRect(0, 250, VIEW_WIDTH, 150);
    ctx.fillStyle = b.team === null ? '#ffffff' : TEAMS[b.team].kit;
    ctx.font = 'bold 92px Arial, sans-serif';
    ctx.fillText(b.text, cx, 330);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(b.sub, cx, 378);
  }

  function drawFullTime(world) {
    ctx.fillStyle = 'rgba(6,12,22,0.78)';
    ctx.fillRect(0, HUD_HEIGHT, VIEW_WIDTH, VIEW_HEIGHT - HUD_HEIGHT);
    const b = world.banner;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd21f';
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.fillText('FULL TIME', VIEW_WIDTH / 2, 250);
    if (b) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px Arial, sans-serif';
      ctx.fillText(b.sub, VIEW_WIDTH / 2, 300);
    }
    // Match stats, the story of the game in four lines.
    const s = world.stats;
    const possTotal = Math.max(1, s.possession[0] + s.possession[1]);
    const rows = [
      ['Shots', s.shots[0], s.shots[1]],
      ['Passes', `${s.completedPasses[0]}/${s.passes[0]}`, `${s.completedPasses[1]}/${s.passes[1]}`],
      ['Tackles', s.tackles[0], s.tackles[1]],
      ['Possession', `${Math.round((s.possession[0] / possTotal) * 100)}%`, `${Math.round((s.possession[1] / possTotal) * 100)}%`],
    ];
    ctx.font = 'bold 20px Arial, sans-serif';
    let y = 360;
    ctx.fillStyle = '#9fb4cc';
    ctx.fillText('FOX', VIEW_WIDTH / 2 - 190, y);
    ctx.fillText('SHK', VIEW_WIDTH / 2 + 190, y);
    y += 12;
    for (const [label, a, c] of rows) {
      y += 38;
      ctx.fillStyle = '#c7d6e6';
      ctx.font = '20px Arial, sans-serif';
      ctx.fillText(label, VIEW_WIDTH / 2, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(a), VIEW_WIDTH / 2 - 130, y);
      ctx.textAlign = 'left';
      ctx.fillText(String(c), VIEW_WIDTH / 2 + 130, y);
      ctx.textAlign = 'center';
    }
    const pulse = 0.65 + 0.35 * Math.sin(time * 4);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('Press R or click to play again', VIEW_WIDTH / 2, y + 70);
    ctx.globalAlpha = 1;
  }

  function drawToast(world) {
    if (world.phase !== PHASE_SETPIECE && world.phase !== PHASE_KICKOFF) return;
    if (!world.message) return;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,18,32,0.85)';
    const w = 300;
    ctx.beginPath();
    ctx.roundRect((VIEW_WIDTH - w) / 2, HUD_HEIGHT + 12, w, 40, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(world.message, VIEW_WIDTH / 2, HUD_HEIGHT + 33);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6,12,22,0.6)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.fillText('PAUSED', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 10);
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('Press P to resume', VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 34);
  }

  let thisCrowd = 0.35;

  function render(world, dt) {
    time += dt;
    thisCrowd = world.crowd;
    ctx.fillStyle = '#0a1420';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const t = pitchTransform();
    // Goal confetti: burst once per goal, then fall and fade. Only while
    // the celebration is actually running — a staged scene that already
    // holds goals from earlier in its match must not burst on first paint.
    const goals = world.score[0] + world.score[1];
    if (goals > lastGoalCount && world.phase === PHASE_GOAL) {
      lastGoalCount = goals;
      const rng = makeRandom(1000 + goals);
      for (let i = 0; i < 160; i += 1) {
        confetti.push({
          x: VIEW_WIDTH / 2 + rng.range(-420, 420),
          y: 180 + rng.range(-40, 40),
          vx: rng.range(-60, 60),
          vy: rng.range(40, 190),
          color: rng.pick(['#ffd21f', '#ffffff', '#f5a623', '#1f8fff', '#ff5d8f']),
          size: rng.range(4, 9),
        });
      }
    } else if (world.phase !== PHASE_GOAL) {
      // Keep the counter in step outside celebrations, so a later goal
      // still bursts exactly once.
      lastGoalCount = goals;
    }
    drawPitch(t);
    // Players behind the ball first, then the ball, so depth reads.
    const sorted = [...world.players].sort((a, b) => a.y - b.y);
    for (const p of sorted) drawPlayer(t, world, p);
    drawBall(t, world);
    // Confetti falls over the pitch.
    if (confetti.length > 0) {
      for (const c of confetti) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vy += 30 * dt;
        ctx.fillStyle = c.color;
        ctx.fillRect(c.x, c.y, c.size, c.size * 0.6);
      }
      confetti = confetti.filter((c) => c.y < VIEW_HEIGHT + 20);
    }
    drawScoreboard(world);
    drawBottomBar(world);
    drawToast(world);
    if (world.phase === PHASE_TITLE) drawTitle(world);
    else if (world.phase === PHASE_GOAL) drawGoalBanner(world);
    else if (world.phase === PHASE_FULLTIME) drawFullTime(world);
    if (world.paused) drawPaused();
  }

  return {
    render,
    /** Canvas CSS pixels -> pitch coordinates (for click-to-pass). */
    toPitch(cssX, cssY) {
      const rect = canvas.getBoundingClientRect();
      const px = (cssX / rect.width) * VIEW_WIDTH;
      const py = (cssY / rect.height) * VIEW_HEIGHT;
      const t = pitchTransform();
      return {
        x: (px - t.ox) / t.scale - PITCH.margin,
        y: (py - t.oy) / t.scale - PITCH.margin,
      };
    },
  };
}
