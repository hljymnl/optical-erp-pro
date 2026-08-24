/**
 * services/prescription.js —— 验光处方服务层
 * 暴露 window.Prescription
 *   - list/get/create/update/listHistory
 *   - saveDraft/loadDraft/clearDraft
 *   - defaultFollowDays / calcSE / roundToQuarter
 *   - smoke(): TR 自验
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;
  var Auth = global.Auth;

  // ============ 常量与工具 ============

  // 验光类型 → 默认复查天数
  var DEFAULT_FOLLOW_DAYS = {
    'computer': 90,    // 电脑验光 3 月
    'subjective': 30,  // 主观验光 1 月
    'refraction': 14,  // 复光 2 周
    'ok_lens': 7       // OK 镜验配 1 周
  };

  var TYPE_LABELS = {
    'computer': '电脑验光',
    'subjective': '主观验光',
    'refraction': '复光',
    'ok_lens': 'OK镜验配'
  };

  function roundToQuarter(val) {
    if (val == null || isNaN(val)) return null;
    var v = Number(val);
    // 四舍五入到 0.25 步长
    var scaled = Math.round(v * 4) / 4;
    return scaled;
  }

  // SE = S + C/2，四舍五入到 0.25 步长
  function calcSE(S, C) {
    if (S == null || isNaN(S)) return null;
    var s = Number(S);
    var c = C == null || isNaN(C) ? 0 : Number(C);
    return roundToQuarter(s + c / 2);
  }

  function addDays(dateStr, days) {
    var d;
    if (dateStr) {
      d = new Date(dateStr);
      if (isNaN(d.getTime())) d = new Date();
    } else {
      d = new Date();
    }
    d.setDate(d.getDate() + (days || 0));
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function todayStr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getAdapter() {
    return StorageAdapter.getInstance();
  }

  function currentStoreId() {
    if (Auth && typeof Auth.currentUser === 'function') {
      var u = Auth.currentUser();
      if (u && u.storeId) return u.storeId;
    }
    return 'store_main';
  }

  // 给 od/os 单眼对象补齐 SE
  function withEyeSE(eye) {
    if (!eye || typeof eye !== 'object') return eye;
    var out = {};
    for (var k in eye) if (Object.prototype.hasOwnProperty.call(eye, k)) out[k] = eye[k];
    out.SE = calcSE(out.S, out.C);
    return out;
  }

  // 给整条处方补齐双眼 SE
  function enrichRecord(r) {
    if (!r) return r;
    r.od = withEyeSE(r.od);
    r.os = withEyeSE(r.os);
    return r;
  }

  // ============ 草稿（localStorage.oerp.draft.{id}） ============
  var DRAFT_NS = 'oerp.draft';

  function _getDraftStore() {
    try {
      var raw = global.localStorage.getItem(DRAFT_NS);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function _setDraftStore(store) {
    try { global.localStorage.setItem(DRAFT_NS, JSON.stringify(store)); } catch (e) {}
  }

  function saveDraft(id, snapshot) {
    if (!id) throw new Error('saveDraft: id 不能为空');
    var store = _getDraftStore();
    store[id] = {
      snapshot: snapshot || null,
      savedAt: Date.now()
    };
    _setDraftStore(store);
    return true;
  }
  function loadDraft(id) {
    if (!id) return null;
    var store = _getDraftStore();
    var rec = store[id];
    return rec ? rec : null;
  }
  function clearDraft(id) {
    if (!id) return false;
    var store = _getDraftStore();
    if (!store[id]) return false;
    delete store[id];
    _setDraftStore(store);
    return true;
  }

  // ============ 服务方法 ============

  /**
   * 列出验光处方（分页）
   * @param {Object} opts customerId?, storeId?, optometristId?, type?, dateFrom?, dateTo?, page?, pageSize?, q?
   */
  function list(opts) {
    opts = opts || {};
    var sa = getAdapter();
    var pageSize = opts.pageSize || 20;
    var page = Math.max(1, opts.page || 1);
    var offset = (page - 1) * pageSize;

    var listOpts = {
      storeId: opts.storeId || currentStoreId(),
      sort: { key: 'createdAt', dir: 'desc' },
      offset: offset,
      limit: pageSize
    };

    listOpts.filter = function (r) {
      // 按 customerId 过滤
      if (opts.customerId && r.customerId !== opts.customerId) return false;
      // 按 optometristId 过滤
      if (opts.optometristId && r.optometristId !== opts.optometristId) return false;
      // 按验光类型过滤
      if (opts.type && r.type !== opts.type) return false;
      // 日期范围（按 createdAt 毫秒）
      if (opts.dateFrom) {
        var from = new Date(opts.dateFrom).getTime();
        if (r.createdAt && r.createdAt < from) return false;
      }
      if (opts.dateTo) {
        var to = new Date(opts.dateTo).getTime() + 24 * 3600 * 1000 - 1;
        if (r.createdAt && r.createdAt > to) return false;
      }
      return true;
    };

    // 模糊搜索（客户名/手机，通过关联 customers 表）
    var q = typeof opts.q === 'string' ? opts.q.trim() : '';
    if (q) {
      var qLow = q.toLowerCase();
      // 先查询匹配的 customerId
      var custRes = sa.query('customers', { q: q, storeId: opts.storeId || currentStoreId(), limit: 9999 });
      var matchedCustIds = {};
      (custRes.items || []).forEach(function (c) { matchedCustIds[c.id] = true; });
      // 直接按客户信息精确匹配手机号/名字
      var prevFilter = listOpts.filter;
      listOpts.filter = function (r) {
        if (!prevFilter(r)) return false;
        // 直接关联 customerId
        if (matchedCustIds[r.customerId]) return true;
        // optometrist 名称模糊
        if (r.optometrist && String(r.optometrist).toLowerCase().indexOf(qLow) >= 0) return true;
        return false;
      };
    }

    var res = sa.list('prescriptions', listOpts);
    res.items = (res.items || []).map(enrichRecord);
    return {
      items: res.items,
      total: res.total,
      page: page,
      pageSize: pageSize,
      totalPages: Math.ceil(res.total / pageSize) || 1
    };
  }

  /**
   * 获取单条处方详情（含全部字段 + 版本列表 history）
   */
  function get(id) {
    if (!id) return null;
    var sa = getAdapter();
    var r = sa.get('prescriptions', id);
    if (!r) return null;
    return enrichRecord(r);
  }

  /**
   * 创建处方
   * 必填：customerId / optometristId / type
   */
  function create(payload) {
    payload = payload || {};
    if (!payload.customerId) throw new Error('create: customerId 必填');
    if (!payload.optometristId) throw new Error('create: optometristId 必填');
    if (!payload.type) throw new Error('create: type 必填（computer/subjective/refraction/ok_lens）');
    if (!DEFAULT_FOLLOW_DAYS[payload.type]) throw new Error('create: 未知的验光类型 ' + payload.type);

    var sa = getAdapter();

    // 查验光师名字
    var optometristName = '';
    try {
      var emp = sa.get('employees', payload.optometristId);
      if (emp) optometristName = emp.name;
    } catch (e) {}

    var record = {
      id: payload.id || undefined,
      customerId: payload.customerId,
      optometristId: payload.optometristId,
      optometrist: optometristName || (payload.optometrist || ''),
      type: payload.type,
      typeLabel: TYPE_LABELS[payload.type] || payload.type,
      version: 1,
      date: payload.date || todayStr(),
      od: withEyeSE(payload.od || {}),
      os: withEyeSE(payload.os || {}),
      pd: payload.pd || null,
      add: payload.add || null,
      biometry: payload.biometry || null,
      okLens: payload.okLens || null,
      receptionist: payload.receptionist || '',
      followUpAt: payload.followUpAt || addDays(payload.date, DEFAULT_FOLLOW_DAYS[payload.type]),
      remark: payload.remark || '',
      storeId: payload.storeId || currentStoreId(),
      history: []  // 历史版本数组，update 时填充
    };

    var saved = sa.put('prescriptions', record);
    return enrichRecord(saved);
  }

  /**
   * 更新处方：保存后 version+1，旧版本以 history 数组保留
   * 返回 {record: 新记录, previous: 旧记录（已浅拷并加 snapshotAt）}
   */
  function update(id, patch) {
    if (!id) throw new Error('update: id 必填');
    patch = patch || {};
    var sa = getAdapter();
    var existing = sa.get('prescriptions', id);
    if (!existing) throw new Error('update: 处方不存在 id=' + id);

    // 先做 previous 快照（浅拷 + snapshotAt）
    var previous = {};
    for (var ek in existing) if (Object.prototype.hasOwnProperty.call(existing, ek)) previous[ek] = existing[ek];
    previous.snapshotAt = Date.now();

    // 构建新记录：深合并关键字段
    var newRec = {};
    for (var k in existing) if (Object.prototype.hasOwnProperty.call(existing, k)) newRec[k] = existing[k];

    // 应用 patch（顶层字段替换，但绝不覆盖 history 数组）
    for (var pk in patch) if (Object.prototype.hasOwnProperty.call(patch, pk)) {
      if (pk === 'history') continue;  // 绝不覆盖历史
      if (pk === 'version') continue;  // version 自动管理
      newRec[pk] = patch[pk];
    }

    // 如果 od/os 改变，重新算 SE
    if (patch.od) newRec.od = withEyeSE(newRec.od);
    if (patch.os) newRec.os = withEyeSE(newRec.os);

    // 如果 type 改变，同步 typeLabel 并调整 followUpAt（若未显式给出）
    if (patch.type && DEFAULT_FOLLOW_DAYS[patch.type]) {
      newRec.typeLabel = TYPE_LABELS[patch.type] || patch.type;
      if (!patch.followUpAt && !existing.followUpAt) {
        newRec.followUpAt = addDays(newRec.date, DEFAULT_FOLLOW_DAYS[patch.type]);
      }
    } else if (patch.type) {
      newRec.typeLabel = TYPE_LABELS[patch.type] || patch.type;
    }

    // version +1
    newRec.version = (existing.version || 1) + 1;

    // 追加 previous 到 history 数组（去重：同一 snapshotAt 不重复）
    var hist = Array.isArray(newRec.history) ? newRec.history.slice() : [];
    var lastSnap = hist.length > 0 ? hist[hist.length - 1] : null;
    if (!lastSnap || lastSnap.snapshotAt !== previous.snapshotAt) {
      hist.push(previous);
    }
    newRec.history = hist;

    var saved = sa.put('prescriptions', newRec);
    return {
      record: enrichRecord(saved),
      previous: enrichRecord(previous)
    };
  }

  /**
   * 返回历史版本数组（版本号倒序），加上当前记录作为最新版本
   */
  function listHistory(id) {
    if (!id) return [];
    var sa = getAdapter();
    var cur = sa.get('prescriptions', id);
    if (!cur) return [];

    var arr = [];
    // 当前记录作为最新
    var curCopy = {};
    for (var k in cur) if (Object.prototype.hasOwnProperty.call(cur, k)) curCopy[k] = cur[k];
    curCopy.snapshotAt = cur.updatedAt || cur.createdAt || Date.now();
    arr.push(enrichRecord(curCopy));

    // history 中历史（从新到旧）
    var hist = Array.isArray(cur.history) ? cur.history : [];
    for (var i = hist.length - 1; i >= 0; i--) {
      var h = hist[i];
      var hc = {};
      for (var hk in h) if (Object.prototype.hasOwnProperty.call(h, hc)) hc[hk] = h[hk];
      // 上面 for...in 写错了，修复
    }
    // 重新填充（上面写砸了）
    arr = [enrichRecord(curCopy)];
    for (var j = hist.length - 1; j >= 0; j--) {
      var hj = hist[j];
      var hjc = {};
      for (var jk in hj) if (Object.prototype.hasOwnProperty.call(hj, jk)) hjc[jk] = hj[jk];
      arr.push(enrichRecord(hjc));
    }
    return arr;
  }

  // ============ 自验 Smoke ============

  async function smoke() {
    var results = [];
    var sa = getAdapter();
    var storeId = currentStoreId();

    // 准备：取一个客户 & 一个验光师
    var custList = sa.list('customers', { storeId: storeId, limit: 1 });
    var customerId = (custList.items && custList.items[0]) ? custList.items[0].id : 'cus_test';
    var empList = sa.list('employees', { storeId: storeId, where: { role: 'optometrist' }, limit: 1 });
    var optometristId = (empList.items && empList.items[0]) ? empList.items[0].id : 'emp_test';

    // ========= TR6.1: SE 计算 =========
    console.log('[TR6.1] 测试 SE 计算：左眼 S=-2.00, C=-0.50, AX=180');
    var rx1 = create({
      customerId: customerId,
      optometristId: optometristId,
      type: 'subjective',
      os: { S: -2.00, C: -0.50, AX: 180, VA: 1.0 },
      od: { S: -1.00, C: -0.25, AX: 90, VA: 1.0 }
    });
    var tr61 = rx1.os && rx1.os.SE === -2.25;
    results.push({
      rule: 'TR6.1',
      pass: tr61,
      expect: 'os.SE = -2.25',
      actual: 'os.SE = ' + (rx1.os ? rx1.os.SE : 'null')
    });
    console.log('[TR6.1] ' + (tr61 ? 'PASS' : 'FAIL') + '  左眼 SE=' + (rx1.os ? rx1.os.SE : 'null'));

    // ========= TR6.2: 历史版本 =========
    console.log('[TR6.2] 测试第二次修改后历史版本数 ≥ 2');
    // 第二次修改
    var up1 = update(rx1.id, {
      os: { S: -2.50, C: -0.75, AX: 175, VA: 1.0 },
      remark: '第二次修改'
    });
    var histAfterV2 = listHistory(rx1.id);
    var tr62a = histAfterV2.length >= 2;
    console.log('[TR6.2] 第二次修改后 history 总数=' + histAfterV2.length +
      '（V' + rx1.version + ' + V1 + 其他？）');

    // 第三次修改（确保 ≥ 2）
    var up2 = update(rx1.id, {
      os: { S: -3.00, C: -1.00, AX: 170, VA: 0.9 },
      remark: '第三次修改'
    });
    var histAfterV3 = listHistory(rx1.id);
    var tr62b = histAfterV3.length >= 2;
    console.log('[TR6.2] 第三次修改后 history 总数=' + histAfterV3.length +
      '（V' + up2.record.version + ' + 历史）');

    // 分别加载前后两版
    var latest = histAfterV3[0];
    var prev = histAfterV3[1];
    var tr62c = !!latest && !!prev && latest.version !== prev.version;
    var tr62 = tr62a && tr62b && tr62c;
    results.push({
      rule: 'TR6.2',
      pass: tr62,
      expect: 'listHistory 长度 ≥ 2 且可分别加载前后版本',
      actual: 'length=' + histAfterV3.length +
        ', latest.version=' + (latest ? latest.version : 'null') +
        ', prev.version=' + (prev ? prev.version : 'null')
    });
    console.log('[TR6.2] ' + (tr62 ? 'PASS' : 'FAIL'));

    // ========= TR6.3: 生物测量 11 项 + OK 镜 11 项 回填 =========
    console.log('[TR6.3] 测试生物测量 11 项 + OK 镜 11 项保存后回填一致');

    var bioOd = {
      flatK: 42.50, steepK: 44.00, kAvg: 43.25, eValue: 0.5,
      hvid: 11.80, wtw: 12.10, pupilLight: 3.8, pupilDark: 6.2,
      cct: 545, al: 25.20
    };
    var bioOs = {
      flatK: 42.75, steepK: 43.75, kAvg: 43.25, eValue: 0.45,
      hvid: 11.70, wtw: 12.00, pupilLight: 3.6, pupilDark: 6.0,
      cct: 540, al: 25.10
    };
    // 额外 IOP 构成"生物测量 11 项"的第11项（IOP_od/IOP_os 视情况视为第11项）
    var iopExtra = { IOP_od: 14, IOP_os: 15 };

    var okOd = {
      brand: '阿尔法', model: 'Alpha-α', design: 'CRT式',
      bc: 8.35, rzd: 0.55, lza: 34.5, oad: 10.6, oz: 6.0,
      lensPower: -3.00, targetRx: -2.75, centralStatus: '良好'
    };
    var okOs = {
      brand: 'CRT', model: 'CRT-100', design: 'VST式',
      bc: 8.40, rzd: 0.50, lza: 35.0, oad: 10.5, oz: 6.2,
      lensPower: -3.25, targetRx: -3.00, centralStatus: '良好'
    };

    var rx3 = create({
      customerId: customerId,
      optometristId: optometristId,
      type: 'ok_lens',
      od: { S: -4.00, C: -1.00, AX: 90, VA: 1.0 },
      os: { S: -4.25, C: -0.75, AX: 85, VA: 1.0 },
      biometry: { od: bioOd, os: bioOs, IOP_od: iopExtra.IOP_od, IOP_os: iopExtra.IOP_os },
      okLens: { od: okOd, os: okOs }
    });

    var fetched = get(rx3.id);
    var diffs = [];

    // 校验生物测量 od
    Object.keys(bioOd).forEach(function (k) {
      var a = fetched && fetched.biometry && fetched.biometry.od ? fetched.biometry.od[k] : undefined;
      var e = bioOd[k];
      if (a !== e) diffs.push('bio.od.' + k + ': expect=' + e + ' actual=' + a);
    });
    // 校验生物测量 os
    Object.keys(bioOs).forEach(function (k) {
      var a = fetched && fetched.biometry && fetched.biometry.os ? fetched.biometry.os[k] : undefined;
      var e = bioOs[k];
      if (a !== e) diffs.push('bio.os.' + k + ': expect=' + e + ' actual=' + a);
    });
    // 校验 IOP
    if (fetched && fetched.biometry && fetched.biometry.IOP_od !== iopExtra.IOP_od) {
      diffs.push('bio.IOP_od: expect=' + iopExtra.IOP_od + ' actual=' + fetched.biometry.IOP_od);
    }
    if (fetched && fetched.biometry && fetched.biometry.IOP_os !== iopExtra.IOP_os) {
      diffs.push('bio.IOP_os: expect=' + iopExtra.IOP_os + ' actual=' + fetched.biometry.IOP_os);
    }
    // 校验 OK 镜 od
    Object.keys(okOd).forEach(function (k) {
      var a = fetched && fetched.okLens && fetched.okLens.od ? fetched.okLens.od[k] : undefined;
      var e = okOd[k];
      if (a !== e) diffs.push('ok.od.' + k + ': expect=' + e + ' actual=' + a);
    });
    // 校验 OK 镜 os
    Object.keys(okOs).forEach(function (k) {
      var a = fetched && fetched.okLens && fetched.okLens.os ? fetched.okLens.os[k] : undefined;
      var e = okOs[k];
      if (a !== e) diffs.push('ok.os.' + k + ': expect=' + e + ' actual=' + a);
    });

    var tr63 = diffs.length === 0;
    results.push({
      rule: 'TR6.3',
      pass: tr63,
      expect: '生物测量11项(眼10项+IOP) + OK镜11项 x 双眼 = 全匹配',
      actual: diffs.length === 0 ? '全部字段一致' : diffs.join('; ')
    });
    console.log('[TR6.3] ' + (tr63 ? 'PASS' : 'FAIL'));
    if (!tr63) diffs.forEach(function (d) { console.log('       DIFF: ' + d); });

    // 清理 smoke 产生的临时处方
    try {
      sa.delete('prescriptions', rx1.id, { soft: false });
      sa.delete('prescriptions', rx3.id, { soft: false });
    } catch (e) {}

    var passedCount = results.filter(function (r) { return r.pass; }).length;
    console.log('\n========== Prescriptions.smoke 汇总 ==========');
    console.log('共 ' + results.length + ' 条规则，通过 ' + passedCount + ' / ' + results.length);
    results.forEach(function (r) {
      console.log((r.pass ? '✅ ' : '❌ ') + r.rule + ': ' + r.actual);
    });

    return {
      ok: passedCount === results.length,
      passed: passedCount,
      total: results.length,
      results: results
    };
  }

  // ============ 对外暴露 ============
  var Prescription = {
    list: list,
    get: get,
    create: create,
    update: update,
    listHistory: listHistory,
    saveDraft: saveDraft,
    loadDraft: loadDraft,
    clearDraft: clearDraft,
    defaultFollowDays: DEFAULT_FOLLOW_DAYS,
    typeLabels: TYPE_LABELS,
    calcSE: calcSE,
    roundToQuarter: roundToQuarter,
    smoke: smoke
  };

  global.Prescription = Prescription;
})(typeof window !== 'undefined' ? window : this);
