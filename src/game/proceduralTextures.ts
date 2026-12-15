import * as THREE from 'three';

export function createArenaFloorTexture(
  baseHex: string,
  accentHex: string,
  theme: 'coastal_motel' | 'honest_casino' | 'town_election' | 'clocktower_collapse',
  maxAnisotropy: number,
): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, size, size);

  if (theme === 'coastal_motel') {
    // Coastal asphalt + weathered boardwalk planks + subtle road grit
    for (let i = 0; i < 1600; i++) {
      const gx = (i * 73) % size;
      const gy = (i * 137) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(10,12,24,0.12)';
      ctx.fillRect(gx, gy, 3, 3);
      bctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#646464';
      bctx.fillRect(gx, gy, 3, 3);
    }
    const tile = 64;
    for (let y = 0; y < size; y += tile) {
      for (let x = 0; x < size; x += tile) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, tile, tile);
        bctx.strokeStyle = '#404040';
        bctx.lineWidth = 3;
        bctx.strokeRect(x, y, tile, tile);
      }
    }
    // Stylized coastal promenade stripes
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, size / 2 - 6, size, 12);
    ctx.globalAlpha = 1;
    rctx.fillStyle = '#a0a0a0';
    rctx.fillRect(0, size / 2 - 6, size, 12);
  } else if (theme === 'honest_casino') {
    // Rich emerald/indigo diamond carpet & gold art-deco trim
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(0, 0, size, size);
    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = alt ? '#312e81' : '#1e293b';
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        ctx.strokeStyle = accentHex;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + step / 2, y + 8);
        ctx.lineTo(x + step - 8, y + step / 2);
        ctx.lineTo(x + step / 2, y + step - 8);
        ctx.lineTo(x + 8, y + step / 2);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 1;

        bctx.fillStyle = alt ? '#9e9e9e' : '#787878';
        bctx.fillRect(x + 3, y + 3, step - 6, step - 6);
        rctx.fillStyle = alt ? '#b8b8b8' : '#6e6e6e';
        rctx.fillRect(x + 3, y + 3, step - 6, step - 6);
      }
    }
  } else if (theme === 'town_election') {
    // Cobblestone plaza with campaign chalk & brass rings
    const cob = 32;
    for (let y = 0; y < size; y += cob) {
      const offset = (y / cob) % 2 === 0 ? 0 : cob / 2;
      for (let x = -cob; x < size + cob; x += cob) {
        const shade = ((x * 13 + y * 7) % 28) - 14;
        ctx.fillStyle = `rgb(${85 + shade}, ${95 + shade}, ${115 + shade})`;
        ctx.fillRect(x + offset + 2, y + 2, cob - 4, cob - 4);
        bctx.fillStyle = `rgb(${150 + shade}, ${150 + shade}, ${150 + shade})`;
        bctx.fillRect(x + offset + 3, y + 3, cob - 6, cob - 6);
      }
    }
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 5;
    ctx.strokeRect(12, 12, size - 24, size - 24);
    ctx.globalAlpha = 1;
  } else {
    // Clocktower shattered obsidian & golden clockwork inlay
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 210, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 130, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(a) * 130, size / 2 + Math.sin(a) * 130);
      ctx.lineTo(size / 2 + Math.cos(a) * 210, size / 2 + Math.sin(a) * 210);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    bctx.strokeStyle = '#e5e5e5';
    bctx.lineWidth = 6;
    bctx.beginPath();
    bctx.arc(size / 2, size / 2, 210, 0, Math.PI * 2);
    bctx.stroke();
    rctx.fillStyle = '#404040';
    rctx.fillRect(0, 0, size, size);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(12, 12);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(12, 12);
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(12, 12);
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap, roughnessMap };
}

export function createMicroReliefBumpTexture(
  kind: 'fabric' | 'metal' | 'brick',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (kind === 'fabric') {
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        ctx.fillStyle = (x + y) % 8 === 0 ? '#9c9c9c' : '#6c6c6c';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else if (kind === 'metal') {
    for (let y = 0; y < size; y += 2) {
      const v = 115 + ((y * 17) % 35);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else {
    for (let y = 0; y < size; y += 16) {
      const off = (y / 16) % 2 === 0 ? 0 : 16;
      for (let x = -16; x < size + 16; x += 32) {
        ctx.fillStyle = '#a8a8a8';
        ctx.fillRect(x + off + 1, y + 1, 30, 14);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createNeonSignTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  neonColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = neonColor;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = neonColor;
  ctx.font = '900 44px "Barlow Condensed", "Impact", sans-serif';
  ctx.fillText(title, 256, 78, 464);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 23px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 134, 464);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    6,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(6, 4, 14, 0.62)');
  grad.addColorStop(0.65, 'rgba(6, 4, 14, 0.26)');
  grad.addColorStop(1, 'rgba(6, 4, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createKatakanaSpriteTexture(
  text: string,
  fillColor: string,
  outlineColor = '#090612',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  ctx.save();
  ctx.translate(128, 68);
  ctx.rotate(-0.08);
  ctx.font = '900 50px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.lineWidth = 11;
  ctx.strokeStyle = outlineColor;
  ctx.strokeText(text, 4, 4);
  ctx.strokeText(text, 0, 0);

  ctx.fillStyle = fillColor;
  ctx.fillText(text, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWorldNameplateTexture(
  text: string,
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 112);

  ctx.fillStyle = 'rgba(15, 11, 28, 0.92)';
  ctx.fillRect(16, 18, 480, 76);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 18, 480, 76);

  ctx.font = '800 34px "Barlow Condensed", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accentColor;
  ctx.fillText(text, 256, 57, 450);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
