/**
 * ai/myopia-forecast.js —— AI 近视进展预测（简单线性回归，最小二乘）
 * 入参：{age, records:[{ageAt, SE, AL?}]}  至少 2 条
 * 返回：{prediction, suggestions, confidence}
 * 自动装配到 AIAdapter.impl.myopiaForecast
 * 导出：window.AI.MyopiaForecast = AIAdapter.impl.myopiaForecast
 */
(function (global) {
  'use strict';

  if (!global.AIAdapter) {
    throw new Error('myopia-forecast.js 依赖 adapter.js，请先加载');
  }
  var AIAdapter = global.AIAdapter;
  global.AI = global.AI || Object.create(null);

  // ========================================================
  // 最小二乘线性回归：y = a + b*x
  // 返回 {a, b, r2}
  // ========================================================
  function _linreg(points) {
    var n = points.length;
    if (n < 2) return null;
    var sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
    for (var i = 0; i < n; i++) {
      var x = points[i].x, y = points[i].y;
      sumX += x; sumY += y;
      sumXY += x * y;
      sumX2 += x * x;
      sumY2 += y * y;
    }
    var b = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    if (!isFinite(b)) b = 0;
    var a = (sumY - b * sumX) / n;

    // 计算 R²
    var meanY = sumY / n;
    var ssTot = 0, ssRes = 0;
    for (var j = 0; j < n; j++) {
      var xp = points[j].x, yp = points[j].y;
      var yHat = a + b * xp;
      ssTot += (yp - meanY) * (yp - meanY);
      ssRes += (yp - yHat) * (yp - yHat);
    }
    var r2 = ssTot === 0 ? 1 : +(1 - ssRes / ssTot).toFixed(4);
    return { a: +a.toFixed(4), b: +b.toFixed(4), r2: r2 };
  }

  // ========================================================
  // 防控建议（按预测 1 年后 SE 分级）
  // ========================================================
  function _suggestionsBySE(predictedSE, age) {
    var tags = [];
    if (predictedSE <= -6.00) {
      tags = [
        { tag: '高度近视防控', detail: '预测 1 年后 SE ≤ -6.00D，进入高度近视区间，需立即联合防控。' },
        { tag: 'OK 镜',     detail: '强烈建议验配角膜塑形镜（OK 镜），控制眼轴增长速度。' },
        { tag: '低浓度阿托品', detail: '联合 0.01% 低浓度阿托品滴眼液，每晚 1 滴，定期查眼压与瞳孔。' },
        { tag: '每日户外 ≥ 2h', detail: '保证日间户外光照累计 ≥ 2 小时，分散到课间与放学后。' },
        { tag: '3 个月复查', detail: '眼轴、屈光度、眼压 3 个月复查 1 次，调整方案。' }
      ];
    } else if (predictedSE <= -3.00) {
      tags = [
        { tag: '中高度近视防控', detail: '预测 1 年后 SE 为 ' + predictedSE.toFixed(2) + 'D，进展速率需重视。' },
        { tag: 'OK 镜 / 离焦软镜', detail: '建议 OK 镜或多点离焦软镜（如 Misight、DIMS）二选一。' },
        { tag: '户外活动', detail: '保证每天日间户外 ≥ 1.5h，周末 ≥ 3h。' },
        { tag: '半年复查', detail: '每 6 个月复查眼轴 AL 与屈光度 SE，记录进展斜率。' }
      ];
    } else {
      tags = [
        { tag: '轻度近视 / 预防', detail: '预测 1 年后 SE 为 ' + predictedSE.toFixed(2) + 'D，仍处于可控区间。' },
        { tag: '户外活动', detail: '坚持每日日间户外 ≥ 1h，光照抑制眼轴增长。' },
        { tag: '读写姿势矫正', detail: '3 个「一」原则：眼离书 1 尺、胸离桌 1 拳、手离笔尖 1 寸；每 20-20-20 休息。' },
        { tag: '半年复查', detail: '每半年复查 1 次屈光度与视力，必要时加测眼轴 AL。' }
      ];
    }
    return tags;
  }

  // ========================================================
  // 同步实现
  // ========================================================
  function _forecastSync(params) {
    params = params || {};
    var age     = params.age;
    var records = Array.isArray(params.records) ? params.records : [];

    // 过滤有效记录
    var valid = [];
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r && typeof r.ageAt === 'number' && typeof r.SE === 'number') {
        valid.push(r);
      }
    }
    valid.sort(function (a, b) { return a.ageAt - b.ageAt; });

    if (valid.length < 2) {
      return {
        ok: false,
        prediction: { oneYearLaterSE: null, oneYearLaterAL: null, slope: null, r2: null },
        suggestions: [{ tag: '数据不足', detail: '至少需要 2 条有效历史记录（含 ageAt 与 SE）才能进行线性回归预测。' }],
        confidence: 0.1,
        score: 0.1,
        warnings: [{ level: 'warn', message: '历史记录不足 2 条，无法给出可靠预测' }],
        debug: { validCount: valid.length }
      };
    }

    // 对 SE 做回归
    var sePoints = [];
    for (var i1 = 0; i1 < valid.length; i1++) {
      sePoints.push({ x: valid[i1].ageAt, y: valid[i1].SE });
    }
    var seReg = _linreg(sePoints);

    // 对 AL 做回归（可选）
    var alPoints = [];
    for (var i2 = 0; i2 < valid.length; i2++) {
      if (typeof valid[i2].AL === 'number') {
        alPoints.push({ x: valid[i2].ageAt, y: valid[i2].AL });
      }
    }
    var alReg = alPoints.length >= 2 ? _linreg(alPoints) : null;

    // 当前年龄（入参 age 未给则取最新记录 ageAt）
    var currAge = (typeof age === 'number') ? age : valid[valid.length - 1].ageAt;
    var oneYearAge = currAge + 1;

    var predSE = +(seReg.a + seReg.b * oneYearAge).toFixed(2);
    var predAL = null;
    if (alReg) {
      predAL = +(alReg.a + alReg.b * oneYearAge).toFixed(2);
    }

    var confidence;
    if (valid.length >= 3) confidence = 0.85 + Math.min(0.1, Math.abs(seReg.r2) * 0.1);
    else                    confidence = 0.6;
    confidence = +confidence.toFixed(3);

    var suggestions = _suggestionsBySE(predSE, currAge);

    return {
      ok: true,
      prediction: {
        oneYearLaterSE: predSE,
        oneYearLaterAL: predAL,
        slope:          { SEPerYear: seReg.b, ALPerYear: alReg ? alReg.b : null },
        r2:             { SE: seReg.r2, AL: alReg ? alReg.r2 : null }
      },
      suggestions: suggestions,
      confidence: confidence,
      score: confidence,
      warnings: valid.length === 2 ? [{
        level: 'info', message: '仅 2 条记录，线性回归置信度较低（confidence=0.6），建议补 3 条以上记录。'
      }] : [],
      debug: {
        currentAge: currAge,
        validRecordCount: valid.length,
        sePoints: sePoints,
        alPoints: alPoints.length ? alPoints : null,
        seReg:   seReg,
        alReg:   alReg
      }
    };
  }

  var asyncImpl = AIAdapter._wrapAsync(_forecastSync);
  AIAdapter._register('myopiaForecast', asyncImpl);
  global.AI.MyopiaForecast = asyncImpl;

})(typeof window !== 'undefined' ? window : this);
