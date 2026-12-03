/* ==========================================================================
   MODULAR 2.9-HEAD AVATAR & R2 WEBP CACHE LOADER (cabin/avatar.js)
   ========================================================================== */
window.CabinAvatar = (() => {
  'use strict';

  const CELL_W = 240;
  const CELL_H = 420;
  const ASSET_CACHE_NAME = 'cabin-assets-v20261207';

  function getAssetsBase() {
    if (window.CABIN_ASSETS_BASE) return String(window.CABIN_ASSETS_BASE).replace(/\/+$/, '');
    try {
      const qs = new URLSearchParams(window.location.search).get('assets');
      if (qs) return qs.replace(/\/+$/, '');
    } catch (_e) {}
    if (['127.0.0.1', 'localhost'].includes(window.location.hostname)) {
      return `${window.location.origin}/cabin-assets/v20261203`;
    }
    return 'https://media.studyenglishwith.me/cabin-assets/v20261203';
  }

  const SKIN_PALETTES = [
    { name: '冷瓷白',   swatch: '#fce8df', mul: [1.04, 1.12, 1.18] },
    { name: '柔象牙',   swatch: '#fbe0d0', mul: [1.02, 1.06, 1.08] },
    { name: '自然皙',   swatch: '#f6c8ae', mul: [1.00, 1.00, 1.00] },
    { name: '粉蜜桃',   swatch: '#f7c1b3', mul: [1.01, 0.96, 0.98] },
    { name: '浅麦暖',   swatch: '#ebba93', mul: [0.96, 0.92, 0.84] },
    { name: '蜂蜜小麦', swatch: '#dfad7d', mul: [0.91, 0.85, 0.72] },
    { name: '焦糖阳光', swatch: '#cd9466', mul: [0.84, 0.74, 0.59] },
    { name: '暖棕古铜', swatch: '#b57d52', mul: [0.74, 0.62, 0.48] },
    { name: '深栗可可', swatch: '#925f41', mul: [0.60, 0.47, 0.36] },
    { name: '黑曜深棕', swatch: '#734932', mul: [0.47, 0.36, 0.28] },
  ];

  const LABELS = {
    hair_boy: ['黑发微分碎盖', '焦糖栗碎发', '海盐狼尾', '银霜冷调', '暮紫偏分', '蜜茶短发', '雾蓝锡纸', '浅金逗号刘海', '暖棕日系中分', '黑金挑染'],
    hair_girl: ['黑茶齐肩短发', '暖栗双麻花辫', '蜜糖双马尾', '月光银长直', '莓果空气卷', '温柔公主切', '薄藤紫丸子头', '浅金慵懒波浪', '黑长直空气刘海', '雾霾蓝法式低扎'],
    hat: ['不戴帽子', '黑色针织冷帽', '奶白贝雷帽', '复古棒球帽', '学院报童帽', '日系渔夫帽', '猫耳潮帽', '焦糖灯芯绒鸭舌', '珍珠发箍', '星月发卡', '格纹礼帽'],
    glasses: ['不戴眼镜', '黑框方镜', '复古金丝圆镜', '冰透银丝边', '暖玳瑁半框', '茶色墨镜', '极夜黑墨镜', '微醺粉渐片', '复古飞行员', '玫瑰金多边形', '护目战术风'],
    top: ['深灰宽松卫衣', '燕麦毛衣开衫', '深海藏青卫衣', '复古皮夹克', '浅蓝牛津衬衫', '奶油高领针织', '墨绿冲锋风衣', '学院黑西装马甲', '薰衣草短卫衣', '海魂条纹长袖'],
    bot_boy: ['水洗蓝牛仔裤', '炭灰休闲工装裤', '深蓝直筒西裤', '米白休闲直筒', '运动短裤', '暖咖灯芯绒裤', '曜黑束脚卫裤', '橄榄工装裤', '深棕学院格裤', '浅卡其九分裤'],
    bot_girl: ['水洗蓝牛仔裤', '炭灰宽腿西裤', '深蓝百褶裙', '米白长裙裤', '藏青学院百褶裙', '暖咖灯芯绒裙裤', '曜黑运动卫裤', '橄榄工装裤', '格纹百褶短裙', '奶白直筒裤'],
    shoe: ['赤足', '黑白帆布鞋', '纯白板鞋', '黑皮乐福鞋', '复古红跑鞋', '焦糖切尔西靴', '冰蓝运动鞋', '马丁短靴', '奶灰慢跑鞋', '拼色德训鞋', '深棕牛津皮鞋'],
  };

  const DEFAULT_AVATAR = {
    name: '',
    gender: 'girl',
    skin: 2,
    hair: 0,
    hat: 0,
    glasses: 0,
    top: 0,
    bot: 0,
    shoe: 1,
    bedHair: '',
  };

  function normalizeAvatar(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const bedHair = src.bedHair === 'short' ? 'short' : (src.bedHair === 'long' ? 'long' : '');
    return {
      name: String(src.name || '').trim().slice(0, 20),
      gender: src.gender === 'boy' ? 'boy' : 'girl',
      skin: Math.max(0, Math.min(9, Math.round(Number(src.skin ?? 2) || 0))),
      hair: Math.max(0, Math.min(9, Math.round(Number(src.hair ?? 0) || 0))),
      hat: Math.max(0, Math.min(10, Math.round(Number(src.hat ?? 0) || 0))),
      glasses: Math.max(0, Math.min(10, Math.round(Number(src.glasses ?? 0) || 0))),
      top: Math.max(0, Math.min(9, Math.round(Number(src.top ?? 0) || 0))),
      bot: Math.max(0, Math.min(9, Math.round(Number(src.bot ?? 0) || 0))),
      shoe: Math.max(0, Math.min(10, Math.round(Number(src.shoe ?? 1) || 0))),
      bedHair,
    };
  }

  function resolveFemaleBedHairStyle(cfg) {
    const a = normalizeAvatar(cfg);
    if (a.bedHair === 'short' || a.bedHair === 'long') return a.bedHair;
    // Short / updo presets: #0 黑茶齐肩短发, #6 薄藤紫丸子头, #9 雾霾蓝法式低扎
    return [0, 6, 9].includes(a.hair) ? 'short' : 'long';
  }

  function encodeCompact(cfg) {
    const a = normalizeAvatar(cfg);
    const out = {
      g: a.gender === 'boy' ? 'b' : 'g',
      v: [a.skin, a.hair, a.hat, a.glasses, a.top, a.bot, a.shoe],
    };
    if (a.bedHair) out.bh = a.bedHair === 'short' ? 's' : 'l';
    return out;
  }

  function decodeCompact(obj, fallbackGender = 'girl') {
    if (!obj || typeof obj !== 'object') return normalizeAvatar({ gender: fallbackGender });
    if (Array.isArray(obj.v) && obj.v.length >= 7) {
      return normalizeAvatar({
        gender: obj.g === 'b' || obj.gender === 'boy' ? 'boy' : 'girl',
        skin: obj.v[0],
        hair: obj.v[1],
        hat: obj.v[2],
        glasses: obj.v[3],
        top: obj.v[4],
        bot: obj.v[5],
        shoe: obj.v[6],
        bedHair: obj.bh === 's' ? 'short' : (obj.bh === 'l' ? 'long' : ''),
      });
    }
    return normalizeAvatar(obj);
  }

  /* ---- Persistent R2 WebP Loader via CacheStorage ---- */
  const _imageCache = new Map();
  const _inflight = new Map();
  let _loadDone = 0;
  let _loadTotal = 0;
  const _progressListeners = new Set();

  function emitProgress() {
    const pct = _loadTotal > 0 ? Math.min(100, Math.round((_loadDone / _loadTotal) * 100)) : 100;
    for (const fn of _progressListeners) {
      try { fn(_loadDone, _loadTotal, pct); } catch (_e) {}
    }
  }

  function onAssetProgress(fn) {
    if (typeof fn === 'function') _progressListeners.add(fn);
    return () => _progressListeners.delete(fn);
  }

  function isSlowOrConstrainedNetwork() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    return Boolean(conn.saveData || (conn.effectiveType && /^(slow-2g|2g|3g)$/i.test(conn.effectiveType)));
  }

  function getFallbackAssetsBase(primaryBase) {
    if (!primaryBase) return '';
    if (primaryBase.includes('media.studyenglishwith.me')) {
      return primaryBase.replace('https://media.studyenglishwith.me', 'https://upload.studyenglishwith.me');
    }
    return '';
  }

  async function fetchAssetWithFallback(url, fallbackUrl) {
    const tryFetch = async (target, ms) => {
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const t = ac ? setTimeout(() => ac.abort(), ms) : null;
      try {
        return await fetch(target, { mode: 'cors', signal: ac ? ac.signal : undefined });
      } finally {
        if (t) clearTimeout(t);
      }
    };
    try {
      const res = await tryFetch(url, 4800);
      if (res && res.ok) return res;
    } catch (_e) {}
    if (fallbackUrl && fallbackUrl !== url) {
      try {
        const fb = await tryFetch(fallbackUrl, 6000);
        if (fb && fb.ok) return fb;
      } catch (_e2) {}
    }
    return null;
  }

  function loadAssetImage(fileName) {
    if (_imageCache.has(fileName)) return Promise.resolve(_imageCache.get(fileName));
    if (_inflight.has(fileName)) return _inflight.get(fileName);

    _loadTotal += 1;
    emitProgress();

    const p = (async () => {
      const primaryBase = getAssetsBase();
      const url = `${primaryBase}/${fileName}`;
      const fbBase = getFallbackAssetsBase(primaryBase);
      const fbUrl = fbBase ? `${fbBase}/${fileName}` : '';
      let blob = null;
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(ASSET_CACHE_NAME);
          let res = await cache.match(url) || (fbUrl ? await cache.match(fbUrl) : null);
          if (!res) {
            res = await fetchAssetWithFallback(url, fbUrl);
            if (res && res.ok) await cache.put(url, res.clone());
          }
          if (res && res.ok) blob = await res.blob();
        } catch (_e) {}
      } else {
        const res = await fetchAssetWithFallback(url, fbUrl);
        if (res && res.ok) blob = await res.blob();
      }
      return await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        let objUrl = '';
        img.onload = () => {
          _imageCache.set(fileName, img);
          _loadDone += 1;
          emitProgress();
          resolve(img);
        };
        img.onerror = () => {
          if (objUrl) URL.revokeObjectURL(objUrl);
          _loadDone += 1;
          emitProgress();
          resolve(null);
        };
        if (blob) {
          objUrl = URL.createObjectURL(blob);
          img.src = objUrl;
        } else {
          img.src = fbUrl || url;
        }
      });
    })();

    _inflight.set(fileName, p);
    return p;
  }

  function getCachedAsset(fileName) {
    return _imageCache.get(fileName) || null;
  }

  const CORE_ATLASES = [
    'avatar-bases.webp',
    'avatar-sleep.webp',
    'avatar-bed-read.webp',
    'avatar-bed-female.webp',
    'avatar-hairs-boy.webp',
    'avatar-hairs-girl.webp',
    'avatar-hats-glasses.webp',
    'avatar-tops.webp',
    'avatar-bots-boy.webp',
    'avatar-bots-girl.webp',
    'avatar-shoes.webp',
  ];

  let _atlasesReady = false;
  let _atlasesPromise = null;

  function ensureCoreAtlases(priorityGender = 'girl') {
    if (_atlasesReady) return Promise.resolve(true);
    if (_atlasesPromise) return _atlasesPromise;

    const first = priorityGender === 'boy'
      ? ['avatar-bases.webp', 'avatar-hairs-boy.webp', 'avatar-tops.webp', 'avatar-bots-boy.webp', 'avatar-hats-glasses.webp', 'avatar-shoes.webp', 'avatar-sleep.webp']
      : ['avatar-bases.webp', 'avatar-hairs-girl.webp', 'avatar-tops.webp', 'avatar-bots-girl.webp', 'avatar-hats-glasses.webp', 'avatar-shoes.webp', 'avatar-sleep.webp'];
    const rest = CORE_ATLASES.filter(f => !first.includes(f));

    _atlasesPromise = Promise.all(first.map(loadAssetImage)).then(() => {
      _atlasesReady = true;
      // On constrained mobile data connections, defer non-active atlases politely via idle callback
      const bgLoad = () => { Promise.all(rest.map(loadAssetImage)).catch(() => {}); };
      if (isSlowOrConstrainedNetwork()) {
        setTimeout(bgLoad, 2400);
      } else if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(bgLoad, { timeout: 1800 });
      } else {
        setTimeout(bgLoad, 600);
      }
      return true;
    });
    return _atlasesPromise;
  }

  /* ---- Skin LUT Cache (Runs at most once per skin+cell!) ---- */
  const _tintedCellCache = new Map();

  function getTintedBaseCell(atlasImg, skinIdx, sx, sy, w, h, keyTag) {
    if (!atlasImg) return null;
    const sk = Math.max(0, Math.min(9, Number(skinIdx) || 2));
    if (sk === 2) return null; // index 2 is native untinted baseline!
    const cacheKey = `${keyTag}|${sk}`;
    if (_tintedCellCache.has(cacheKey)) return _tintedCellCache.get(cacheKey);

    const can = document.createElement('canvas');
    can.width = w;
    can.height = h;
    const c = can.getContext('2d');
    c.drawImage(atlasImg, sx, sy, w, h, 0, 0, w, h);
    const imgData = c.getImageData(0, 0, w, h);
    const d = imgData.data;
    const [mr, mg, mb] = SKIN_PALETTES[sk].mul;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a <= 30) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const lum = (r + g + b) / 3;
      if (r > 155 && g > 115 && (r - b) > 22 && (g - b) > 4 && (r - g) < 88 && lum > 125) {
        d[i] = Math.min(255, Math.max(0, Math.round(r * mr)));
        d[i + 1] = Math.min(255, Math.max(0, Math.round(g * mg)));
        d[i + 2] = Math.min(255, Math.max(0, Math.round(b * mb)));
      }
    }
    c.putImageData(imgData, 0, 0);
    _tintedCellCache.set(cacheKey, can);
    return can;
  }

  /* ---- Composite Baked Sprite Cache ---- */
  const _spriteCache = new Map();

  function signatureOf(cfg) {
    const a = normalizeAvatar(cfg);
    return `${a.gender[0]}${a.skin}-${a.hair}-${a.hat}-${a.glasses}-${a.top}-${a.bot}-${a.shoe}-${a.bedHair || ''}`;
  }

  function clearExpiredSpriteCache() {
    if (_spriteCache.size > 140) {
      const keys = Array.from(_spriteCache.keys()).slice(0, 40);
      keys.forEach(k => _spriteCache.delete(k));
    }
  }

  function drawSleepHairLayer(ctx, hairsImg, hairCol, row) {
    const hTmp = document.createElement('canvas');
    hTmp.width = 240;
    hTmp.height = 260;
    const hc = hTmp.getContext('2d');
    hc.save();
    hc.translate(240, 0);
    hc.scale(-1, 1);
    hc.drawImage(hairsImg, hairCol * CELL_W, row * CELL_H, CELL_W, 240, 0, 0, CELL_W, 240);
    hc.restore();

    ctx.save();
    ctx.translate(-26 + 117, -24 + 108);
    ctx.rotate(-38 * Math.PI / 180);
    ctx.drawImage(hTmp, -117, -108);
    ctx.restore();
  }

  function bakeSleepSprite(a, bases, sleepImg, hairsImg, flipToNE) {
    const can = document.createElement('canvas');
    can.width = 300;
    can.height = 240;
    const c = can.getContext('2d');

    if (hairsImg) {
      // Back hair sits behind the sleeping torso/arm to prevent foreground hair overlap
      drawSleepHairLayer(c, hairsImg, a.hair, 0);
    }

    if (sleepImg) {
      const tinted = getTintedBaseCell(sleepImg, a.skin, 0, 0, 300, 240, 'sleep');
      if (tinted) c.drawImage(tinted, 0, 0);
      else c.drawImage(sleepImg, 0, 0);
    }

    if (hairsImg) {
      drawSleepHairLayer(c, hairsImg, a.hair, 1);
    }

    const out = document.createElement('canvas');
    out.width = 320;
    out.height = 280;
    const oc = out.getContext('2d');
    oc.save();
    oc.translate(160, 140);
    if (flipToNE) {
      oc.scale(-1, 1);
      oc.rotate(-10 * Math.PI / 180);
    } else {
      oc.rotate(10 * Math.PI / 180);
    }
    oc.drawImage(can, -150, -120);
    oc.restore();
    return out;
  }

  function drawFlippedHeadAccessory(ctx, sheet, col, row, scale, pivX, pivY, targetX, targetY, degClockwise) {
    if (!sheet) return;
    ctx.save();
    ctx.translate(targetX, targetY);
    ctx.rotate(degClockwise * Math.PI / 180);
    ctx.scale(-1, 1);
    ctx.drawImage(
      sheet,
      col * CELL_W, row * CELL_H, CELL_W, CELL_H,
      -(CELL_W - pivX) * scale, -pivY * scale, CELL_W * scale, CELL_H * scale
    );
    ctx.restore();
  }

  function bakeBedReadSprite(a, brImg, hairsImg, _hatsGlasses) {
    const can = document.createElement('canvas');
    can.width = 340;
    can.height = 340;
    const c = can.getContext('2d');

    // Undressed bed reading: strip outdoor clothes, headwear, earmuffs & glasses cleanly to eliminate clipping
    if (hairsImg) {
      drawFlippedHeadAccessory(c, hairsImg, a.hair, 0, 1.22, 119.5, 114, 197, 109, 7.5);
    }
    if (brImg) {
      const tinted = getTintedBaseCell(brImg, a.skin, 0, 0, 340, 340, 'bed_read');
      if (tinted) c.drawImage(tinted, 0, 0);
      else c.drawImage(brImg, 0, 0);
    }
    if (hairsImg) {
      drawFlippedHeadAccessory(c, hairsImg, a.hair, 1, 1.22, 119.5, 114, 197, 109, 7.5);
    }
    return can;
  }

  function getFemaleBedSprite(a, pose, femaleBedImg) {
    if (a.gender !== 'girl' || !femaleBedImg || !femaleBedImg.complete || femaleBedImg.naturalWidth < 680) {
      return null;
    }
    const style = resolveFemaleBedHairStyle(a);
    const isRead = pose === 'bed_read';
    const cw = isRead ? 340 : 320;
    const ch = isRead ? 340 : 280;
    const sx = style === 'short' ? 340 : 0;
    const sy = isRead ? 0 : 340;
    const can = document.createElement('canvas');
    can.width = cw;
    can.height = ch;
    const c = can.getContext('2d');
    const tinted = getTintedBaseCell(femaleBedImg, a.skin, sx, sy, cw, ch, `fbed_${pose}_${style}`);
    if (tinted) c.drawImage(tinted, 0, 0);
    else c.drawImage(femaleBedImg, sx, sy, cw, ch, 0, 0, cw, ch);
    return can;
  }

  function getBakedPoseCanvas(rawCfg, pose = 'idle', floor = '1F') {
    const a = normalizeAvatar(rawCfg);
    const bases = getCachedAsset('avatar-bases.webp');
    if (!bases) return null;

    const pKey = pose === 'sleep' ? `sleep_${floor === '1F' ? '1f' : 'b1'}` : pose;
    const cacheKey = `${signatureOf(a)}|${pKey}`;
    if (_spriteCache.has(cacheKey)) return _spriteCache.get(cacheKey);

    const hairsImg = getCachedAsset(a.gender === 'boy' ? 'avatar-hairs-boy.webp' : 'avatar-hairs-girl.webp');
    const hatsGlasses = getCachedAsset('avatar-hats-glasses.webp');
    const topsImg = getCachedAsset('avatar-tops.webp');
    const botsImg = getCachedAsset(a.gender === 'boy' ? 'avatar-bots-boy.webp' : 'avatar-bots-girl.webp');
    const shoesImg = getCachedAsset('avatar-shoes.webp');
    const sleepImg = getCachedAsset('avatar-sleep.webp');
    const bedReadImg = getCachedAsset('avatar-bed-read.webp');
    const femaleBedImg = a.gender === 'girl' ? getCachedAsset('avatar-bed-female.webp') : null;

    if (pose === 'bed_read') {
      const bakedRead = getFemaleBedSprite(a, 'bed_read', femaleBedImg) || bakeBedReadSprite(a, bedReadImg, hairsImg, hatsGlasses);
      clearExpiredSpriteCache();
      _spriteCache.set(cacheKey, bakedRead);
      return bakedRead;
    }

    if (pose === 'sleep') {
      const bakedSleep = getFemaleBedSprite(a, 'sleep', femaleBedImg) || bakeSleepSprite(a, bases, sleepImg, hairsImg, floor === '1F' || floor === 'B1');
      clearExpiredSpriteCache();
      _spriteCache.set(cacheKey, bakedSleep);
      return bakedSleep;
    }

    const gRow = a.gender === 'boy' ? 0 : 1;
    // Map logical pose -> bases col + clothing row
    let baseCol = 0; // idle
    let clothRow = 0;
    let hx = 0, hy = 0;
    let flipHairGl = false;
    let showClothes = true;

    if (pose === 'walk_0') { baseCol = 1; clothRow = 1; }
    else if (pose === 'walk_2') { baseCol = 2; clothRow = 2; }
    else if (pose === 'desk') { baseCol = 3; clothRow = 3; hx = -9; hy = 14; }
    else if (pose === 'toilet') { baseCol = 4; clothRow = 4; hx = -3; hy = 15; flipHairGl = true; }
    else if (pose === 'shower') { baseCol = 5; showClothes = false; } // Choice 1.A: shower removes clothes, hats, glasses!

    const can = document.createElement('canvas');
    can.width = CELL_W;
    can.height = CELL_H;
    const c = can.getContext('2d');

    // Layer 1: Back Hair
    if (hairsImg) {
      if (flipHairGl) {
        c.save(); c.translate(CELL_W + hx, hy); c.scale(-1, 1);
        c.drawImage(hairsImg, a.hair * CELL_W, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
        c.restore();
      } else {
        c.drawImage(hairsImg, a.hair * CELL_W, 0, CELL_W, CELL_H, hx, hy, CELL_W, CELL_H);
      }
    }

    // Layer 2: Tinted Character Base Body
    const baseTag = `b_${gRow}_${baseCol}`;
    const tintedBase = getTintedBaseCell(bases, a.skin, baseCol * CELL_W, gRow * CELL_H, CELL_W, CELL_H, baseTag);
    if (tintedBase) {
      c.drawImage(tintedBase, 0, 0);
    } else {
      c.drawImage(bases, baseCol * CELL_W, gRow * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    }

    // Plan B: Lock clean default original outfit (原皮) and hide bulky hats/earmuffs on seated/headphone/restroom poses to avoid clipping
    const useOriginalPoseSkin = ['desk', 'music', 'toilet'].includes(pose);
    const drawShoe = useOriginalPoseSkin ? 1 : a.shoe;
    const drawBot = useOriginalPoseSkin ? 0 : a.bot;
    const drawTop = useOriginalPoseSkin ? 0 : a.top;
    const drawGlasses = useOriginalPoseSkin && pose === 'music' ? 0 : a.glasses;
    const drawHat = useOriginalPoseSkin ? 0 : a.hat;

    // Layer 3-5: Shoes -> Bottoms -> Tops (hidden for shower)
    if (showClothes) {
      if (shoesImg && drawShoe > 0) {
        c.drawImage(shoesImg, drawShoe * CELL_W, clothRow * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
      }
      if (botsImg) {
        c.drawImage(botsImg, drawBot * CELL_W, clothRow * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
      }
      if (topsImg) {
        c.drawImage(topsImg, drawTop * CELL_W, clothRow * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
      }
    }

    // Layer 6: Front Hair + Bangs
    if (hairsImg) {
      if (flipHairGl) {
        c.save(); c.translate(CELL_W + hx, hy); c.scale(-1, 1);
        c.drawImage(hairsImg, a.hair * CELL_W, CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
        c.restore();
      } else {
        c.drawImage(hairsImg, a.hair * CELL_W, CELL_H, CELL_W, CELL_H, hx, hy, CELL_W, CELL_H);
      }
    }

    // Layer 7-8: Glasses & Hats (hidden for shower/headphone/desk/toilet hats)
    if (showClothes && hatsGlasses) {
      if (drawGlasses > 0) {
        if (flipHairGl) {
          c.save(); c.translate(CELL_W + hx, hy); c.scale(-1, 1);
          c.drawImage(hatsGlasses, drawGlasses * CELL_W, CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
          c.restore();
        } else {
          c.drawImage(hatsGlasses, drawGlasses * CELL_W, CELL_H, CELL_W, CELL_H, hx, hy, CELL_W, CELL_H);
        }
      }
      if (drawHat > 0) {
        if (flipHairGl) {
          c.save(); c.translate(CELL_W + hx, hy); c.scale(-1, 1);
          c.drawImage(hatsGlasses, drawHat * CELL_W, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
          c.restore();
        } else {
          c.drawImage(hatsGlasses, drawHat * CELL_W, 0, CELL_W, CELL_H, hx, hy, CELL_W, CELL_H);
        }
      }
    }

    // Layer 9: Pose Special Overlays (headphones for music / sparkles for mirror)
    if (pose === 'music') {
      c.drawImage(bases, 6 * CELL_W, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    } else if (pose === 'mirror') {
      c.drawImage(bases, 6 * CELL_W, CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    }

    clearExpiredSpriteCache();
    _spriteCache.set(cacheKey, can);
    return can;
  }

  function renderPreviewToCanvas(targetCanvas, rawCfg, pose = 'idle') {
    if (!targetCanvas) return;
    const baked = getBakedPoseCanvas(rawCfg, pose, '1F');
    const c = targetCanvas.getContext('2d');
    c.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    if (!baked) return;
    const scale = Math.min(targetCanvas.width / baked.width, targetCanvas.height / baked.height);
    const dw = baked.width * scale;
    const dh = baked.height * scale;
    c.drawImage(baked, (targetCanvas.width - dw) * 0.5, (targetCanvas.height - dh) * 0.5, dw, dh);
  }

  function renderHeadshotToCanvas(targetCanvas, rawCfg) {
    if (!targetCanvas) return;
    const baked = getBakedPoseCanvas(rawCfg, 'idle', '1F');
    const c = targetCanvas.getContext('2d');
    c.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    if (!baked) return;
    // Crop tightly around head (y = 8..228 inside 240x420)
    c.drawImage(baked, 16, 10, 208, 208, 0, 0, targetCanvas.width, targetCanvas.height);
  }

  function invalidateCache() {
    _spriteCache.clear();
  }

  return {
    SKIN_PALETTES,
    LABELS,
    DEFAULT_AVATAR,
    getAssetsBase,
    normalizeAvatar,
    resolveFemaleBedHairStyle,
    encodeCompact,
    decodeCompact,
    loadAssetImage,
    getCachedAsset,
    ensureCoreAtlases,
    onAssetProgress,
    getBakedPoseCanvas,
    renderPreviewToCanvas,
    renderHeadshotToCanvas,
    invalidateCache,
  };
})();
