/**
 * ai/frame-selector.js —— AI 选镜助手（本地规则实现）
 * 自动装配到 AIAdapter.impl.frameSelector
 * 导出：window.AI.FrameSelector = AIAdapter.impl.frameSelector
 */
(function (global) {
  'use strict';

  if (!global.AIAdapter) {
    throw new Error('frame-selector.js 依赖 adapter.js，请先加载');
  }
  var AIAdapter = global.AIAdapter;
  global.AI = global.AI || Object.create(null);

  // ========================================================
  // 规则一：脸型与框型映射
  // ========================================================
  var FACE_SHAPE_RULES = {
    round:  { categories: ['square', 'cat-eye'],  note: '圆脸适合方形/猫眼框，中和圆润感' },
    square: { categories: ['oval', 'round'],     note: '方脸适合椭圆/圆框，柔化棱角' },
    oval:   { categories: ['any'],               note: '鹅蛋脸万能适配，任何框型皆可' },
    heart:  { categories: ['butterfly', 'round'], note: '心形脸适合蝴蝶/圆框，平衡额头与下巴' },
    long:   { categories: ['large', 'oval'],     note: '长脸适合大框/椭圆框，横向比例拉宽' }
  };

  // ========================================================
  // 规则二：度数与折射率映射（按 |SE| 绝对值）
  // ========================================================
  function _refractionIndexBySE(absSE) {
    if (absSE >= 6)  return { index: ['1.74', '1.67'], note: '高度数推荐 1.74/1.67 高折射率，镜片更薄更轻' };
    if (absSE >= 4)  return { index: ['1.67', '1.60'], note: '中高度数推荐 1.67/1.60 折射率，兼顾轻薄与性价比' };
    if (absSE >= 2)  return { index: ['1.60'],         note: '中度数推荐 1.60 折射率，性价比较高' };
    return                     { index: ['1.56', '1.50'], note: '低度数可选 1.56/1.50，成本更优' };
  }

  // ========================================================
  // 模拟镜架库（5 款 × 各脸型/价位段覆盖）
  // 实际项目可替换为从 StorageAdapter 查 skus 表过滤 category='frame'
  // ========================================================
  var MOCK_FRAMES = [
    { name: '雷朋 Wayfarer 经典 方形镜框',       brand: '雷朋',   category: 'square',    price: 1999, tags: ['square','unisex','classic'] },
    { name: '木九十 复古圆框 棕色镜框',          brand: '木九十', category: 'round',     price: 2656, tags: ['round','retro','unisex'] },
    { name: '海伦凯勒 猫眼款 黑色镜框',          brand: '海伦凯勒', category: 'cat-eye', price: 1280, tags: ['cat-eye','feminine'] },
    { name: 'GUCCI 奢华款 蝴蝶镜框',             brand: 'GUCCI',  category: 'butterfly', price: 4580, tags: ['butterfly','luxury','feminine'] },
    { name: '精工 钛架 大框 枪色镜框',           brand: '精工',   category: 'large',     price: 3200, tags: ['large','masculine','titanium'] },
    { name: 'PRADA 时尚款 椭圆框 金色镜框',      brand: 'PRADA',  category: 'oval',      price: 1014, tags: ['oval','unisex','fashion'] },
    { name: '派丽蒙 儿童款 弹性 TR90 方形镜框',  brand: '派丽蒙', category: 'square',    price: 598,  tags: ['square','kids','budget'] },
    { name: 'CK 简约款 蓝色椭圆镜框',            brand: 'CK',     category: 'oval',      price: 3745, tags: ['oval','minimalist','unisex'] }
  ];

  function _matchGender(gender, frame) {
    if (gender === 'F') {
      if (frame.tags.indexOf('masculine') >= 0) return 0.5;
      if (frame.tags.indexOf('feminine') >= 0)  return 1.0;
      return 0.85;
    }
    if (gender === 'M') {
      if (frame.tags.indexOf('feminine') >= 0)  return 0.5;
      if (frame.tags.indexOf('masculine') >= 0) return 1.0;
      return 0.85;
    }
    return 0.9;
  }

  function _matchFaceShape(faceShape, frame) {
    var rule = FACE_SHAPE_RULES[faceShape];
    if (!rule) return 0.7;
    var cats = rule.categories;
    if (cats[0] === 'any') return 0.95;
    if (cats.indexOf(frame.category) >= 0) return 1.0;
    // 间接匹配度
    return 0.55;
  }

  function _matchBudget(price, min, max) {
    if (typeof min !== 'number') min = 0;
    if (typeof max !== 'number' || max <= 0) max = Infinity;
    if (price >= min && price <= max) return 1.0;
    if (price < min) return Math.max(0.4, price / min);
    return Math.max(0.4, max / price);
  }

  // ========================================================
  // 核心：选镜同步实现
  // ========================================================
  function _frameSelectorSync(params) {
    params = params || {};
    var faceShape = params.faceShape || 'oval';
    var gender    = params.gender    || 'other';
    var budgetMin = params.budgetMin || 0;
    var budgetMax = params.budgetMax || 0;
    var leftSE    = typeof params.leftSE  === 'number' ? params.leftSE  : 0;
    var rightSE   = typeof params.rightSE === 'number' ? params.rightSE : 0;
    var maxAbsSE  = Math.max(Math.abs(leftSE), Math.abs(rightSE));

    var ri = _refractionIndexBySE(maxAbsSE);
    var faceRule = FACE_SHAPE_RULES[faceShape] || FACE_SHAPE_RULES.oval;

    // 尝试从 StorageAdapter 取真实 skus（若可用）
    var pool = [];
    try {
      if (global.StorageAdapter && typeof global.StorageAdapter.getInstance === 'function') {
        var inst = global.StorageAdapter.getInstance();
        if (inst && typeof inst.list === 'function') {
          var r = inst.list('skus', { limit: 200 });
          if (r && r.items && r.items.length) {
            for (var i = 0; i < r.items.length; i++) {
              var s = r.items[i];
              if (s.category === 'frame' && !s.deletedAt) {
                pool.push({
                  name: s.name, brand: s.brand || '通用', category: s.series || 'oval',
                  price: s.price, tags: ['db']
                });
              }
            }
          }
        }
      }
    } catch (e) { /* ignore，fallback 到 mock */ }

    if (pool.length < 5) {
      // 不够 5 条或 db 不可用 → 用 MOCK_FRAMES 补足
      for (var j = 0; j < MOCK_FRAMES.length; j++) pool.push(MOCK_FRAMES[j]);
    }

    // 打分并排序
    var scored = [];
    for (var k = 0; k < pool.length; k++) {
      var f = pool[k];
      var sFace   = _matchFaceShape(faceShape, f);
      var sGender = _matchGender(gender, f);
      var sBudget = _matchBudget(f.price, budgetMin, budgetMax);
      var score   = (sFace * 0.45) + (sGender * 0.20) + (sBudget * 0.35);

      scored.push({
        name: f.name,
        brand: f.brand,
        category: f.category,
        price: f.price,
        reason: faceRule.note +
          '；' + (sBudget < 1 ? '价格偏离预算但款式适配度高' : '价格在预算范围内') +
          '；性别匹配度 ' + Math.round(sGender * 100) + '%。',
        refractionIndex: ri.index.join('/'),
        refractionNote:  ri.note,
        score: +(score.toFixed(3))
      });
    }
    scored.sort(function (a, b) { return b.score - a.score; });

    // 去重（按 name）并取前 5
    var seen = Object.create(null);
    var picked = [];
    for (var m = 0; m < scored.length && picked.length < 5; m++) {
      if (seen[scored[m].name]) continue;
      seen[scored[m].name] = true;
      picked.push(scored[m]);
    }

    var overallScore = 0;
    for (var n = 0; n < picked.length; n++) overallScore += picked[n].score;
    overallScore = picked.length ? +(overallScore / picked.length).toFixed(3) : 0;

    return {
      ok: true,
      result: picked,
      score: overallScore,
      warnings: [],
      debug: {
        input: { faceShape: faceShape, gender: gender, budgetMin: budgetMin, budgetMax: budgetMax, leftSE: leftSE, rightSE: rightSE },
        refractionIndex: ri.index,
        faceShapeNote: faceRule.note,
        candidateCount: scored.length
      }
    };
  }

  // 注册到 AIAdapter（包一层异步 + mockDelay）
  var asyncImpl = AIAdapter._wrapAsync(_frameSelectorSync);
  AIAdapter._register('frameSelector', asyncImpl);
  global.AI.FrameSelector = asyncImpl;

})(typeof window !== 'undefined' ? window : this);
