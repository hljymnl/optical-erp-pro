/**
 * services/account.js —— 账号管理服务
 * 暴露 window.Account
 * 依赖顺序：storage/adapter.js → services/auth.js → services/roles.js → services/account.js
 */
(function (global) {
  'use strict';

  var StorageAdapter = global.StorageAdapter;
  var Auth = global.Auth;
  var Roles = global.Roles;

  function _getAdapter() {
    if (StorageAdapter && typeof StorageAdapter.getInstance === 'function') {
      return StorageAdapter.getInstance();
    }
    return null;
  }

  // 列出所有员工（包括软删的用 opts.includeDeleted=true）
  function _listAllEmployees(includeDeleted) {
    var ad = _getAdapter();
    if (!ad) return [];
    var opts = includeDeleted ? { includeDeleted: true } : {};
    var r = ad.list('employees', opts);
    if (r && typeof r.then === 'function') return [];
    return (r && r.items) || [];
  }

  function _findEmployeeByPhone(phone, includeDeleted) {
    phone = String(phone || '').trim();
    var list = _listAllEmployees(includeDeleted);
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].phone || '') === phone) return list[i];
    }
    return null;
  }

  function _findEmployeeById(id, includeDeleted) {
    if (!id) return null;
    var list = _listAllEmployees(includeDeleted);
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id || '') === String(id)) return list[i];
    }
    return null;
  }

  function _countBosses() {
    var list = _listAllEmployees(false);
    var count = 0;
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var role = Roles ? Roles.normalizeRole(r.role) : r.role;
      if (role === 'boss') count++;
    }
    return count;
  }

  // 剥离敏感字段后的员工安全视图
  function _safe(emp) {
    if (!emp) return null;
    return {
      id: emp.id,
      phone: emp.phone,
      name: emp.name,
      role: emp.role,
      storeId: emp.storeId,
      createdAt: emp.createdAt,
      updatedAt: emp.updatedAt,
      deletedAt: emp.deletedAt || null
    };
  }

  // =============== 公开 API ===============

  /**
   * 查询员工列表
   * @param {object} opts {page?, pageSize?, q?, storeId?, includeDeleted?, role?}
   * @returns {{ok:boolean, items:Array, total:number, page:number, pageSize:number, error?:string}}
   */
  function list(opts) {
    opts = opts || {};
    try {
      var ad = _getAdapter();
      if (!ad) return { ok: false, items: [], total: 0, page: 1, pageSize: 20, error: 'StorageAdapter 未就绪' };
      var page = typeof opts.page === 'number' && opts.page > 0 ? opts.page : 1;
      var pageSize = typeof opts.pageSize === 'number' && opts.pageSize > 0 ? opts.pageSize : 20;
      var offset = (page - 1) * pageSize;

      var filter = null;
      if (opts.role) {
        (function () {
          var want = Roles.normalizeRole(opts.role);
          filter = function (r) {
            return Roles.normalizeRole(r.role) === want;
          };
        })();
      }

      var params = {
        limit: pageSize,
        offset: offset,
        sort: [{ key: 'createdAt', dir: 'desc' }],
        includeDeleted: !!opts.includeDeleted,
        storeId: opts.storeId || undefined,
        filter: filter
      };

      var res;
      if (opts.q && typeof opts.q === 'string' && opts.q.trim()) {
        res = ad.query('employees', {
          q: opts.q.trim(),
          limit: pageSize,
          offset: offset,
          sort: [{ key: 'createdAt', dir: 'desc' }],
          includeDeleted: !!opts.includeDeleted,
          storeId: opts.storeId || undefined
        });
      } else {
        res = ad.list('employees', params);
      }

      var items = (res && res.items || []).map(_safe);
      var total = res && typeof res.total === 'number' ? res.total : items.length;

      // 如果带了额外 role 过滤且用了 query（query 不支持 filter 回调混合），重算
      if (opts.role && opts.q) {
        var want2 = Roles.normalizeRole(opts.role);
        items = items.filter(function (e) {
          return Roles.normalizeRole(e.role) === want2;
        });
        // total 可能不准，这里简化
      }

      return {
        ok: true,
        items: items,
        total: total,
        page: page,
        pageSize: pageSize
      };
    } catch (e) {
      return {
        ok: false, items: [], total: 0, page: 1, pageSize: 20,
        error: (e && e.message) ? e.message : String(e)
      };
    }
  }

  /**
   * 创建员工
   * @param {{phone:string, name?:string, role:string, storeId?:string, pin:string}} payload
   * @returns {Promise<{ok:boolean, user?:object, error?:string}>}
   */
  function create(payload) {
    payload = payload || {};
    var phone = String(payload.phone || '').trim();
    var pin = String(payload.pin || '');
    var name = String(payload.name || '').trim() || ('员工-' + phone.slice(-4));
    var roleRaw = String(payload.role || '').trim();
    var role = Roles ? Roles.normalizeRole(roleRaw) : null;
    var storeId = String(payload.storeId || '').trim() || 'store_main';

    return Promise.resolve().then(function () {
      // 校验
      if (!/^1\d{10}$/.test(phone)) {
        return { ok: false, error: '手机号格式不正确（需 11 位中国大陆手机号）' };
      }
      if (pin.length < 4) {
        return { ok: false, error: 'PIN 至少 4 位' };
      }
      if (!role) {
        var valid = [];
        if (Roles && Roles.ROLES) {
          for (var k in Roles.ROLES) valid.push(k);
        }
        return { ok: false, error: '角色无效，可选：' + valid.join('/') };
      }

      // phone 唯一性（含软删除的也不允许重号，避免 restore 后冲突）
      var exist = _findEmployeeByPhone(phone, true);
      if (exist) {
        return { ok: false, error: '该手机号已存在（账号已占用或曾在回收站）' };
      }

      // 使用 Auth 内的 hashPin
      var hashFn = (Auth && Auth._internal && typeof Auth._internal.hashPin === 'function')
        ? Auth._internal.hashPin
        : null;

      if (!hashFn) {
        return { ok: false, error: 'Auth.hashPin 未就绪，无法生成 PIN 哈希' };
      }

      return hashFn(pin).then(function (hp) {
        var ad = _getAdapter();
        if (!ad) return { ok: false, error: 'StorageAdapter 未就绪' };
        var newEmp = {
          phone: phone,
          name: name,
          role: role,
          storeId: storeId,
          pin_salt: hp.salt,
          pin_hash: hp.hash
        };
        var r = ad.put('employees', newEmp);
        if (!r) return { ok: false, error: '写入员工表失败' };
        return { ok: true, user: _safe(r) };
      });
    });
  }

  /**
   * 更新员工（姓名 / 角色 / 门店）
   * 防锁：若已是唯一 boss，不能把自己改为非 boss
   * @param {string} id
   * @param {{name?:string, role?:string, storeId?:string}} patch
   * @returns {{ok:boolean, user?:object, error?:string}}
   */
  function update(id, patch) {
    patch = patch || {};
    try {
      var ad = _getAdapter();
      if (!ad) return { ok: false, error: 'StorageAdapter 未就绪' };
      var emp = _findEmployeeById(id, false);
      if (!emp) return { ok: false, error: '员工不存在' };

      var currentUser = (Auth && typeof Auth.currentUser === 'function') ? Auth.currentUser() : null;
      var isSelf = currentUser && String(currentUser.id) === String(emp.id);

      // 准备 patch
      var next = {};
      for (var k in emp) if (Object.prototype.hasOwnProperty.call(emp, k)) next[k] = emp[k];

      if (patch.name !== undefined) next.name = String(patch.name);

      if (patch.storeId !== undefined) next.storeId = String(patch.storeId);

      if (patch.role !== undefined) {
        var newRole = Roles ? Roles.normalizeRole(patch.role) : null;
        if (!newRole) return { ok: false, error: '角色无效' };
        var oldRole = Roles ? Roles.normalizeRole(emp.role) : emp.role;

        // 防锁：唯一 boss 不能改自己为非 boss
        if (isSelf && oldRole === 'boss' && newRole !== 'boss') {
          if (_countBosses() <= 1) {
            return { ok: false, error: '不能将自己改为非老板角色（当前为唯一 boss，会导致管理员锁定）' };
          }
        }
        next.role = newRole;
      }

      var r = ad.put('employees', next);
      if (!r) return { ok: false, error: '更新员工表失败' };
      return { ok: true, user: _safe(r) };
    } catch (e) {
      return { ok: false, error: (e && e.message) ? e.message : String(e) };
    }
  }

  /**
   * 软删除员工（禁止删除当前登录用户）
   * @param {string} id
   * @returns {{ok:boolean, error?:string}}
   */
  function remove(id) {
    try {
      var ad = _getAdapter();
      if (!ad) return { ok: false, error: 'StorageAdapter 未就绪' };
      var emp = _findEmployeeById(id, false);
      if (!emp) return { ok: false, error: '员工不存在' };

      var currentUser = (Auth && typeof Auth.currentUser === 'function') ? Auth.currentUser() : null;
      if (currentUser && String(currentUser.id) === String(emp.id)) {
        return { ok: false, error: '不能删除当前登录用户' };
      }

      var r = ad.delete('employees', id, { soft: true });
      if (!r) return { ok: false, error: '删除失败' };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e && e.message) ? e.message : String(e) };
    }
  }

  /**
   * 返回角色定义（来自 Roles.ROLES）
   * @returns {object}
   */
  function roles() {
    if (Roles && Roles.ROLES) return Roles.ROLES;
    return {};
  }

  var Account = {
    list: list,
    create: create,
    update: update,
    remove: remove,
    roles: roles,
    _internal: {
      _findEmployeeById: _findEmployeeById,
      _findEmployeeByPhone: _findEmployeeByPhone,
      _countBosses: _countBosses
    }
  };

  global.Account = Account;
})(typeof window !== 'undefined' ? window : this);
