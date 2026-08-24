/**
 * ai/prescription-review.js —— AI 验光复核（本地规则实现）
 * 检测 3 类异常：① 年度加深 ② 轴位突变 ③ 眼轴 AL 超龄阈值
 * 自动装配到 AIAdapter.impl.prescriptionReview
 * 导出：window.AI.PrescriptionReview = AIAdapter.impl.prescriptionReview
 */
(function (global) {
  'use strict';

  if (!global.AIAdapter) {
    throw new Error('prescription-review.js 依赖 adapter.js，请先加载');
  }
  var AIAdapter = global.AIAdapter;
  global.AI = global.AI || Object.create(null);

  // ========================================================
  // AL 超龄阈值表（7-18 岁，单位 mm）
  // 年龄→阈值；其他年龄按邻近节点插值或给出宽松值
  // ========================================================
  var AL_THRESHOLDS = [
    { age: 7,  limit: 23.5 },
    { age: 10, limit: 24.0 },
    { age: 12, limit: 24.5 },
    { age: 15, limit: 25.0 },
    { age: 18, limit: 25.3 }
  ];

  function _alLimitForAge(age) {
    if (age == null || isNaN(age)) return null;
    if (age < 7)   return 23.3;
    if (age >= 18) return 25.4;
    // 线性插值
    for (var i = 0; i < AL_THRESHOLDS.length - 1; i++) {
      var a = AL_THRESHOLDS[i], b = AL_THRESHOLDS[i + 1];
      if (age >= a.age && age <= b.age) {
        var t = (age - a.age) / (b.age - a.age);
        return +(a.limit + (b.limit - a.limit) * t).toFixed(2);
      }
    }
    return 25.3;
  }

  // ========================================================
  // 工具：时间差（毫秒 → 月）
  // ========================================================
  function _monthsBetween(t1, t2) {
    if (t1 == null || t2 == null) return Infinity;
    var d1 = new Date(t1).getTime();
    var d2 = new Date(t2).getTime();
    if (isNaN(d1) || isNaN(d2)) return Infinity;
    return Math.abs(d2 - d1) / (1000 * 60 * 60 * 24 * 30);
  }

  function _absDeltaS(curr, prev) {
    if (typeof curr !== 'number' || typeof prev !== 'number') return null;
    return Math.abs(curr - prev);
  }

  // 轴位突变判定：考虑 180° 等价
  // |Δ| > 30 或 ||Δ| - 180| > 30
  function _axDeltaJump(axNew, axOld) {
    if (typeof axNew !== 'number' || typeof axOld !== 'number') return null;
    var delta = Math.abs(axNew - axOld);
    var alt = Math.abs(delta - 180);
    return (delta > 30) && (alt > 30);
  }

  function _axDeltaAbs(axNew, axOld) {
    if (typeof axNew !== 'number' || typeof axOld !== 'number') return null;
    var delta = Math.abs(axNew - axOld);
    var alt = Math.abs(delta - 180);
    return Math.min(delta, alt);
  }

  // ========================================================
  // 同步实现
  // ========================================================
  function _reviewSync(params) {
    params = params || {};
    var current  = params.current  || {};
    var history  = Array.isArray(params.history) ? params.history : [];

    var currAge  = current.age;
    var currLeft  = current.left  || {};
    var currRight = current.right || {};

    var warnings = [];
    var hitCategories = Object.create(null);

    // 找最近一条历史记录（距 current 12 个月窗口内；或最新一条）
    var latestPrev = null;
    var within12 = null;
    for (var i = 0; i < history.length; i++) {
      var h = history[i];
      var months = _monthsBetween(current.createdAt, h.createdAt);
      if (months > 0 && months <= 12) {
        if (!within12 || _monthsBetween(current.createdAt, within12.createdAt) > months) {
          within12 = h;
        }
      }
      if (!latestPrev) {
        latestPrev = h;
      } else {
        var t1 = new Date(latestPrev.createdAt || 0).getTime();
        var t2 = new Date(h.createdAt || 0).getTime();
        if (t2 > t1) latestPrev = h;
      }
    }
    var prev = within12 || latestPrev;

    // ========= 异常 ①：年度加深 =========
    if (prev && typeof currAge === 'number' && currAge < 18) {
      var monthsGap = _monthsBetween(current.createdAt, prev.createdAt);
      if (monthsGap <= 18) { // 放宽到 18 个月仍记为年度比较
        var prevLeft  = prev.left  || {};
        var prevRight = prev.right || {};
        var dL = _absDeltaS(currLeft.S, prevLeft.S);
        var dR = _absDeltaS(currRight.S, prevRight.S);

        if (dL != null && dL > 1.0) {
          hitCategories['year_deepening'] = true;
          warnings.push({
            level: 'danger',
            category: 'year_deepening',
            eye: 'L',
            message: '左眼年度球镜加深 ' + dL.toFixed(2) + 'D，超过 1.00D 警戒线（距上次 ' + Math.round(monthsGap) + ' 个月）',
            suggestion: '建议排查近距离用眼时长与光照环境；可考虑 OK 镜或低浓度阿托品联合防控；3 个月复查。',
            score: 0.92
          });
        }
        if (dR != null && dR > 1.0) {
          hitCategories['year_deepening'] = true;
          warnings.push({
            level: 'danger',
            category: 'year_deepening',
            eye: 'R',
            message: '右眼年度球镜加深 ' + dR.toFixed(2) + 'D，超过 1.00D 警戒线（距上次 ' + Math.round(monthsGap) + ' 个月）',
            suggestion: '建议排查近距离用眼时长与光照环境；可考虑 OK 镜或低浓度阿托品联合防控；3 个月复查。',
            score: 0.92
          });
        }
      }
    }

    // ========= 异常 ②：轴位突变 =========
    if (prev) {
      var prevL2 = prev.left  || {};
      var prevR2 = prev.right || {};
      var jumpL = _axDeltaJump(currLeft.AX, prevL2.AX);
      var jumpR = _axDeltaJump(currRight.AX, prevR2.AX);
      var dLax = _axDeltaAbs(currLeft.AX, prevL2.AX);
      var dRax = _axDeltaAbs(currRight.AX, prevR2.AX);

      if (jumpL === true) {
        hitCategories['ax_jump'] = true;
        warnings.push({
          level: 'warn',
          category: 'ax_jump',
          eye: 'L',
          message: '左眼轴位突变 ' + dLax.toFixed(0) + '°（上次 ' + prevL2.AX + ' → 本次 ' + currLeft.AX + '），超过 30° 阈值',
          suggestion: '建议复核电脑验光仪与主观验光结果一致性；确认检影或交叉柱镜记录；必要时重测。',
          score: 0.85
        });
      }
      if (jumpR === true) {
        hitCategories['ax_jump'] = true;
        warnings.push({
          level: 'warn',
          category: 'ax_jump',
          eye: 'R',
          message: '右眼轴位突变 ' + dRax.toFixed(0) + '°（上次 ' + prevR2.AX + ' → 本次 ' + currRight.AX + '），超过 30° 阈值',
          suggestion: '建议复核电脑验光仪与主观验光结果一致性；确认检影或交叉柱镜记录；必要时重测。',
          score: 0.85
        });
      }
    }

    // ========= 异常 ③：眼轴 AL 超龄阈值 =========
    if (typeof currAge === 'number') {
      var limit = _alLimitForAge(currAge);
      if (limit != null) {
        var alL = currLeft.AL;
        var alR = currRight.AL;
        if (typeof alL === 'number' && alL > limit) {
          hitCategories['al_over'] = true;
          warnings.push({
            level: 'danger',
            category: 'al_over',
            eye: 'L',
            message: '左眼眼轴 AL=' + alL.toFixed(2) + 'mm 超过 ' + currAge + ' 岁阈值 ' + limit.toFixed(2) + 'mm（超标 +' + (alL - limit).toFixed(2) + 'mm）',
            suggestion: '近视进展风险高，建议立即建立眼轴追踪档案；联合 OK 镜/低浓度阿托品；缩短复查间隔至 3 个月。',
            score: 0.9
          });
        }
        if (typeof alR === 'number' && alR > limit) {
          hitCategories['al_over'] = true;
          warnings.push({
            level: 'danger',
            category: 'al_over',
            eye: 'R',
            message: '右眼眼轴 AL=' + alR.toFixed(2) + 'mm 超过 ' + currAge + ' 岁阈值 ' + limit.toFixed(2) + 'mm（超标 +' + (alR - limit).toFixed(2) + 'mm）',
            suggestion: '近视进展风险高，建议立即建立眼轴追踪档案；联合 OK 镜/低浓度阿托品；缩短复查间隔至 3 个月。',
            score: 0.9
          });
        }
      }
    }

    // 统计命中类别数量，用于 score
    var hitCount = Object.keys(hitCategories).length;
    var overallScore;
    if (warnings.length === 0) overallScore = 0.98;
    else {
      var sum = 0;
      for (var w = 0; w < warnings.length; w++) sum += warnings[w].score || 0;
      overallScore = +(sum / warnings.length).toFixed(3);
    }

    var infoMsgs = [];
    if (hitCount === 0) {
      infoMsgs.push({
        level: 'info', category: 'pass', eye: 'both',
        message: '本次验光与历史对比未检出明显异常，3 类复核项均通过。',
        suggestion: '常规保存处方并按标准复查周期回访。',
        score: 0.98
      });
    }

    return {
      ok: true,
      warnings: warnings.length ? warnings : infoMsgs,
      result: warnings.concat(infoMsgs),
      score: overallScore,
      debug: {
        input: { currentAge: currAge, historyCount: history.length, comparedWith: prev ? (prev.createdAt || 'latest') : null },
        categoriesHit: Object.keys(hitCategories),
        alLimitForAge: _alLimitForAge(currAge)
      }
    };
  }

  var asyncImpl = AIAdapter._wrapAsync(_reviewSync);
  AIAdapter._register('prescriptionReview', asyncImpl);
  global.AI.PrescriptionReview = asyncImpl;

})(typeof window !== 'undefined' ? window : this);
