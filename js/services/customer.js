/**
 * services/customer.js —— 客户服务层
 * 暴露 window.Customer
 * 依赖顺序：ui.js → storage/adapter.js → services/auth.js → services/customer.js
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;
  var Auth = global.Auth;

  function _getAdapter() {
    if (StorageAdapter && typeof StorageAdapter.getInstance === 'function') {
      return StorageAdapter.getInstance();
    }
    return null;
  }

  function _currentStoreId() {
    if (Auth && typeof Auth.currentUser === 'function') {
      var u = Auth.currentUser();
      if (u && u.storeId) return u.storeId;
    }
    return 'store_main';
  }

  // 根据生日计算年龄
  function _calcAge(birthday) {
    if (!birthday) return null;
    var b = new Date(birthday);
    if (isNaN(b.getTime())) return null;
    var now = new Date();
    var age = now.getFullYear() - b.getFullYear();
    var m = now.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age--;
    return age;
  }

  // 计算累计消费（根据 orders 表统计）
  function _calcTotalSpent(customerId, storeId) {
    var ad = _getAdapter();
    if (!ad) return 0;
    try {
      var result = ad.list('orders', {
        storeId: storeId,
        where: { customerId: customerId }
      });
      var items = (result && result.items) || [];
      var total = 0;
      for (var i = 0; i < items.length; i++) {
        if (items[i].paidAmount && typeof items[i].paidAmount === 'number') {
          total += items[i].paidAmount;
        } else if (items[i].totalAmount && typeof items[i].totalAmount === 'number') {
          total += items[i].totalAmount;
        }
      }
      return total;
    } catch (e) { return 0; }
  }

  // 计算最近到店时间（取 orders/appointments 最近时间）
  function _calcLastVisit(customerId, storeId) {
    var ad = _getAdapter();
    if (!ad) return null;
    var latest = null;
    try {
      var orders = ad.list('orders', {
        storeId: storeId, where: { customerId: customerId },
        sort: { key: 'createdAt', dir: 'desc' }, limit: 1
      });
      if (orders && orders.items && orders.items.length > 0) {
        latest = orders.items[0].createdAt;
      }
    } catch (e) {}
    try {
      var appts = ad.list('appointments', {
        storeId: storeId, where: { customerId: customerId },
        sort: { key: 'createdAt', dir: 'desc' }, limit: 1
      });
      if (appts && appts.items && appts.items.length > 0) {
        var t = appts.items[0].createdAt;
        if (latest == null || t > latest) latest = t;
      }
    } catch (e) {}
    return latest;
  }

  // 列表项补充计算字段
  function _enrichListItem(c) {
    c.age = _calcAge(c.birthday);
    c.totalSpent = _calcTotalSpent(c.id, c.storeId);
    c.lastVisitAt = _calcLastVisit(c.id, c.storeId);
    return c;
  }

  /**
   * Customer.search({q, tags, source, storeId, page=1, pageSize=20})
   * - q: 模糊匹配 name/phone/remark/tags
   * - tags: 字符串或字符串数组，要求包含所有传入 tag（AND）
   * - source: 来源精确匹配
   * - storeId: 门店，默认当前登录用户门店
   * 返回 {items:[], total, page, pageSize, pages}
   */
  function search(params) {
    params = params || {};
    var ad = _getAdapter();
    if (!ad) throw new Error('StorageAdapter 未就绪');

    var storeId = params.storeId || _currentStoreId();
    var page = Math.max(1, parseInt(params.page) || 1);
    var pageSize = Math.max(1, parseInt(params.pageSize) || 20);
    var offset = (page - 1) * pageSize;
    var q = typeof params.q === 'string' ? params.q.trim().toLowerCase() : '';
    var source = params.source || null;
    var tagsFilter = params.tags || null;
    // normalize tagsFilter to array
    if (tagsFilter && typeof tagsFilter === 'string') tagsFilter = [tagsFilter];

    var opts = {
      storeId: storeId,
      sort: [{ key: 'updatedAt', dir: 'desc' }, { key: 'createdAt', dir: 'desc' }]
    };

    // 自定义 filter：叠加 q（扩展：对 name/phone/remark/tags 模糊）+ tags + source
    var customFilters = [];
    if (q) {
      customFilters.push(function (r) {
        var haystack = [
          r.name, r.phone, r.remark,
          (r.idCard || r.idcard || '')
        ];
        for (var i = 0; i < haystack.length; i++) {
          var v = haystack[i];
          if (v != null && typeof v === 'string' && v.toLowerCase().indexOf(q) >= 0) return true;
          if (v != null && typeof v === 'number' && String(v).indexOf(q) >= 0) return true;
        }
        if (Array.isArray(r.tags)) {
          for (var j = 0; j < r.tags.length; j++) {
            if (String(r.tags[j]).toLowerCase().indexOf(q) >= 0) return true;
          }
        }
        return false;
      });
    }
    if (source) {
      customFilters.push(function (r) { return r.source === source; });
    }
    if (tagsFilter && tagsFilter.length > 0) {
      customFilters.push(function (r) {
        if (!Array.isArray(r.tags)) return false;
        for (var i = 0; i < tagsFilter.length; i++) {
          if (r.tags.indexOf(tagsFilter[i]) < 0) return false;
        }
        return true;
      });
    }

    if (customFilters.length > 0) {
      opts.filter = function (r) {
        for (var i = 0; i < customFilters.length; i++) {
          if (!customFilters[i](r)) return false;
        }
        return true;
      };
    }

    // 先取总数
    var totalResult = ad.list('customers', {
      storeId: opts.storeId,
      filter: opts.filter,
      sort: opts.sort
    });
    var total = totalResult.total;
    var pages = Math.max(1, Math.ceil(total / pageSize));

    var listResult = ad.list('customers', {
      storeId: opts.storeId,
      filter: opts.filter,
      sort: opts.sort,
      offset: offset,
      limit: pageSize
    });

    var items = (listResult.items || []).map(_enrichListItem);
    return {
      items: items,
      total: total,
      page: page,
      pageSize: pageSize,
      pages: pages
    };
  }

  /**
   * Customer.get(id)
   * 返回客户详情 + 近 5 处方 + 近 5 订单 + 近 3 预约
   */
  function get(id) {
    var ad = _getAdapter();
    if (!ad) throw new Error('StorageAdapter 未就绪');
    if (!id) return null;
    var c = ad.get('customers', id);
    if (!c) return null;
    c = _enrichListItem(c);

    // 近 5 处方
    try {
      var pres = ad.list('prescriptions', {
        storeId: c.storeId,
        where: { customerId: c.id },
        sort: [{ key: 'createdAt', dir: 'desc' }],
        limit: 5
      });
      c.recentPrescriptions = (pres && pres.items) || [];
    } catch (e) { c.recentPrescriptions = []; }

    // 近 5 订单
    try {
      var ords = ad.list('orders', {
        storeId: c.storeId,
        where: { customerId: c.id },
        sort: [{ key: 'createdAt', dir: 'desc' }],
        limit: 5
      });
      c.recentOrders = (ords && ords.items) || [];
    } catch (e) { c.recentOrders = []; }

    // 近 3 预约
    try {
      var appts = ad.list('appointments', {
        storeId: c.storeId,
        where: { customerId: c.id },
        sort: [{ key: 'createdAt', dir: 'desc' }],
        limit: 3
      });
      c.recentAppointments = (appts && appts.items) || [];
    } catch (e) { c.recentAppointments = []; }

    return c;
  }

  /**
   * 校验手机号在同 storeId 下唯一
   * 返回 {ok: boolean, error?: string, exist?: record}
   */
  function _checkPhoneUnique(phone, storeId, excludeId) {
    if (!phone) return { ok: true };
    var ad = _getAdapter();
    if (!ad) return { ok: false, error: 'StorageAdapter 未就绪' };
    var result = ad.list('customers', {
      storeId: storeId,
      filter: function (r) {
        return String(r.phone || '') === String(phone) && r.id !== excludeId;
      }
    });
    if (result && result.items && result.items.length > 0) {
      return { ok: false, error: '该手机号已存在客户档案', exist: result.items[0] };
    }
    return { ok: true };
  }

  /**
   * Customer.create(payload)
   * 必填：name、phone
   * 校验：phone 在同 storeId 下唯一
   */
  function create(payload) {
    payload = payload || {};
    var name = String(payload.name || '').trim();
    var phone = String(payload.phone || '').trim();
    if (!name) throw new Error('姓名不能为空');
    if (!phone) throw new Error('手机号不能为空');
    if (!/^1\d{10}$/.test(phone)) throw new Error('手机号格式不正确（需 11 位手机号）');

    var storeId = payload.storeId || _currentStoreId();

    var uniq = _checkPhoneUnique(phone, storeId, null);
    if (!uniq.ok) throw new Error(uniq.error || '手机号已存在');

    var record = {
      name: name,
      phone: phone,
      gender: payload.gender || null,
      birthday: payload.birthday || null,
      idCard: payload.idCard || null,
      source: payload.source || null,
      tags: Array.isArray(payload.tags) ? payload.tags.slice() : [],
      firstVisitAt: payload.firstVisitAt || null,
      storeId: storeId,
      remark: payload.remark || null,
      optometryHistory: Array.isArray(payload.optometryHistory) ? payload.optometryHistory.slice() : []
    };

    var ad = _getAdapter();
    if (!ad) throw new Error('StorageAdapter 未就绪');
    return ad.put('customers', record);
  }

  /**
   * Customer.update(id, patch)
   * 更新部分字段（非覆盖）
   */
  function update(id, patch) {
    if (!id) throw new Error('id 不能为空');
    patch = patch || {};
    var ad = _getAdapter();
    if (!ad) throw new Error('StorageAdapter 未就绪');

    var existing = ad.get('customers', id);
    if (!existing) throw new Error('客户不存在或已删除');

    // 如果 patch 包含 phone，校验唯一性
    if (Object.prototype.hasOwnProperty.call(patch, 'phone') && patch.phone != null) {
      var newPhone = String(patch.phone).trim();
      if (!newPhone) throw new Error('手机号不能为空');
      if (!/^1\d{10}$/.test(newPhone)) throw new Error('手机号格式不正确');
      var uniq = _checkPhoneUnique(newPhone, existing.storeId, id);
      if (!uniq.ok) throw new Error(uniq.error || '手机号已存在');
      existing.phone = newPhone;
    }

    // 如果 patch 包含 name，校验
    if (Object.prototype.hasOwnProperty.call(patch, 'name') && patch.name != null) {
      var newName = String(patch.name).trim();
      if (!newName) throw new Error('姓名不能为空');
      existing.name = newName;
    }

    // 其余字段合并
    var patchKeys = ['gender', 'birthday', 'idCard', 'source', 'tags', 'firstVisitAt', 'storeId', 'remark', 'optometryHistory'];
    for (var i = 0; i < patchKeys.length; i++) {
      var k = patchKeys[i];
      if (Object.prototype.hasOwnProperty.call(patch, k)) {
        if (k === 'tags' || k === 'optometryHistory') {
          existing[k] = Array.isArray(patch[k]) ? patch[k].slice() : [];
        } else {
          existing[k] = patch[k];
        }
      }
    }

    return ad.put('customers', existing);
  }

  /**
   * Customer.remove(id) - 软删除
   */
  function remove(id) {
    if (!id) throw new Error('id 不能为空');
    var ad = _getAdapter();
    if (!ad) throw new Error('StorageAdapter 未就绪');
    return !!ad.delete('customers', id, { soft: true });
  }

  /**
   * 获取所有标签（用于筛选 chip）
   */
  function getAllTags(storeId) {
    storeId = storeId || _currentStoreId();
    var ad = _getAdapter();
    if (!ad) return [];
    var result = ad.list('customers', { storeId: storeId });
    var items = (result && result.items) || [];
    var set = Object.create(null);
    for (var i = 0; i < items.length; i++) {
      var t = items[i].tags;
      if (!Array.isArray(t)) continue;
      for (var j = 0; j < t.length; j++) {
        set[t[j]] = true;
      }
    }
    return Object.keys(set).sort();
  }

  /**
   * 获取所有来源（用于下拉）
   */
  function getAllSources(storeId) {
    storeId = storeId || _currentStoreId();
    var ad = _getAdapter();
    if (!ad) return [];
    var result = ad.list('customers', { storeId: storeId });
    var items = (result && result.items) || [];
    var set = Object.create(null);
    for (var i = 0; i < items.length; i++) {
      var s = items[i].source;
      if (s) set[s] = true;
    }
    return Object.keys(set).sort();
  }

  // ========================================================
  // Smoke Test
  // ========================================================
  /**
   * Customer.smoke()：TR5.1 自验
   * - create → search(q=姓名) 能命中
   * - update 改手机 → get 新值
   * - remove 软删 → search 默认不出现；用 includeDeleted 或 recycle_bin 可得
   */
  async function smoke() {
    var result = { ok: true, steps: [], errors: [] };
    var TEST_STORE = 'store_main';
    var ad = _getAdapter();

    function step(name, detail) {
      result.steps.push({ name: name, detail: detail || '' });
    }
    function fail(name, err) {
      result.ok = false;
      var msg = (err && err.message) ? err.message : String(err);
      result.errors.push({ step: name, error: msg });
      step('FAIL: ' + name, msg);
    }

    var rand = ('t' + Date.now().toString(36) + Math.floor(Math.random() * 10000).toString(36));
    var testName = '烟测客户_' + rand;
    var testPhone = '138' + String(10000000 + Math.floor(Math.random() * 89999999));
    var testPhone2 = '139' + String(10000000 + Math.floor(Math.random() * 89999999));
    var createdId = null;

    try {
      // Step 1: create
      step('1. Customer.create 新增客户', 'name=' + testName + ', phone=' + testPhone);
      var created = create({
        name: testName, phone: testPhone,
        gender: '男', tags: ['烟测', 'VIP'],
        source: '测试', storeId: TEST_STORE,
        remark: 'smoke test 客户'
      });
      createdId = created.id;
      if (!createdId) throw new Error('create 返回无 id');
      step('1.ok', 'id=' + createdId);

      // Step 2: search(q=姓名) 命中
      step('2. Customer.search(q=姓名) 命中');
      var search1 = search({ q: testName, storeId: TEST_STORE, page: 1, pageSize: 20 });
      var hit = null;
      for (var i = 0; i < search1.items.length; i++) {
        if (search1.items[i].id === createdId) { hit = search1.items[i]; break; }
      }
      if (!hit) throw new Error('search(q=姓名) 未命中，items.length=' + search1.items.length);
      if (hit.phone !== testPhone) throw new Error('命中但 phone 不匹配: ' + hit.phone);
      step('2.ok', '命中 customer.phone=' + hit.phone + ', total=' + search1.total);

      // Step 3: update 改手机
      step('3. Customer.update 改手机', 'from=' + testPhone + ', to=' + testPhone2);
      var updated = update(createdId, { phone: testPhone2 });
      if (updated.phone !== testPhone2) throw new Error('update 返回 phone 未变: ' + updated.phone);

      // Step 3.5: get 详情新值
      step('3.5. Customer.get 校验新手机');
      var detail = get(createdId);
      if (!detail) throw new Error('get 返回 null');
      if (detail.phone !== testPhone2) throw new Error('get 手机仍是旧值: ' + detail.phone);
      if (!Array.isArray(detail.recentPrescriptions)) throw new Error('get 缺少 recentPrescriptions');
      if (!Array.isArray(detail.recentOrders)) throw new Error('get 缺少 recentOrders');
      if (!Array.isArray(detail.recentAppointments)) throw new Error('get 缺少 recentAppointments');
      step('3.5.ok', 'detail.phone=' + detail.phone +
        ', pres#' + detail.recentPrescriptions.length +
        ', order#' + detail.recentOrders.length +
        ', appt#' + detail.recentAppointments.length);

      // Step 4: remove 软删
      step('4. Customer.remove 软删', 'id=' + createdId);
      var removed = remove(createdId);
      if (!removed) throw new Error('remove 返回 false');

      // Step 4.1: 默认 search 不出现
      step('4.1. 默认 search 不出现');
      var searchDefault = search({ q: testPhone2, storeId: TEST_STORE });
      var stillThere = false;
      for (var k = 0; k < searchDefault.items.length; k++) {
        if (searchDefault.items[k].id === createdId) { stillThere = true; break; }
      }
      if (stillThere) throw new Error('软删后默认 search 仍可找到该客户');
      step('4.1.ok', '默认 search 未找到该客户');

      // Step 4.2: includeDeleted 可见（直接走 adapter.list）
      step('4.2. StorageAdapter.list includeDeleted 或 recycle_bin 验证');
      var listDel = ad.list('customers', { storeId: TEST_STORE, includeDeleted: true,
        filter: function (r) { return r.id === createdId; } });
      var recycleHit = null;
      try {
        var bin = ad.list('recycle_bin', { storeId: TEST_STORE,
          filter: function (r) { return r.tableName === 'customers' && r.recordId === createdId; } });
        recycleHit = (bin && bin.items && bin.items.length > 0) ? bin.items[0] : null;
      } catch (e) {}
      if (!(listDel && listDel.items && listDel.items.length > 0) && !recycleHit) {
        throw new Error('软删后 includeDeleted 或 recycle_bin 均无法找到');
      }
      step('4.2.ok',
        (listDel && listDel.items && listDel.items.length > 0 ? 'includeDeleted 可找到' : '') +
        (recycleHit ? ' recycle_bin 有记录(' + recycleHit.id + ')' : ''));

      // 清理：物理删除烟测数据（让 smoke 可重复运行）
      try {
        ad.delete('customers', createdId, { soft: false });
        // 清 recycle_bin 中对应记录
        if (recycleHit) ad.delete('recycle_bin', recycleHit.id, { soft: false });
      } catch (e) { /* ignore */ }

      step('✅ smoke 全部通过');
    } catch (err) {
      fail('smoke', err);
      // 清理：尝试物理删除
      try {
        if (createdId) {
          ad.delete('customers', createdId, { soft: false });
          var bin2 = ad.list('recycle_bin', { storeId: TEST_STORE,
            filter: function (r) { return r.tableName === 'customers' && r.recordId === createdId; } });
          if (bin2 && bin2.items && bin2.items.length > 0) {
            for (var y = 0; y < bin2.items.length; y++) ad.delete('recycle_bin', bin2.items[y].id, { soft: false });
          }
        }
      } catch (e2) { /* ignore */ }
    }

    return result;
  }

  var Customer = {
    search: search,
    get: get,
    create: create,
    update: update,
    remove: remove,
    getAllTags: getAllTags,
    getAllSources: getAllSources,
    smoke: smoke,
    _internal: {
      _calcAge: _calcAge,
      _calcTotalSpent: _calcTotalSpent,
      _calcLastVisit: _calcLastVisit,
      _checkPhoneUnique: _checkPhoneUnique,
      _currentStoreId: _currentStoreId
    }
  };

  global.Customer = Customer;
})(typeof window !== 'undefined' ? window : this);
