/**
 * services/auth.js —— 登录态服务（适配 StorageAdapter.employees 表）
 * 暴露 window.Auth
 * 依赖顺序：ui.js → storage/adapter.js → services/auth.js（本文件）
 * 变更（Task 2.5）：
 *   - 员工登录：查 StorageAdapter.employees + 员工 PIN（SHA-256 salt）
 *   - 演示账号：首次登录若 employees 中不存在对应 phone，则自动补写
 *   - 暴露 Auth.ensureDemoUsers() 供自测
 */
(function (global) {
  'use strict';

  var SESSION_KEY = 'oerp.session';
  var StorageAdapter = global.StorageAdapter;

  // ========== 工具：16 字符随机 salt（字母数字） ==========
  function randomSalt(len) {
    len = len || 16;
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      var arr = new Uint8Array(len);
      global.crypto.getRandomValues(arr);
      for (var i = 0; i < len; i++) out += chars[arr[i] % chars.length];
    } else {
      for (var j = 0; j < len; j++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }

  // ========== 轻量 sha256：优先 WebCrypto.subtle，退化为"_plain:"前缀明文 ==========
  function canUseSubtle() {
    try {
      return !!(global.crypto && global.crypto.subtle &&
                typeof global.crypto.subtle.digest === 'function' &&
                typeof TextEncoder !== 'undefined');
    } catch (e) { return false; }
  }

  function sha256(str) {
    return new Promise(function (resolve) {
      if (!canUseSubtle()) {
        console.warn('[Auth] WebCrypto.subtle 不可用（需 https 或 localhost），PIN 将以明文降级存储。当前页面协议: ' +
          (global.location ? global.location.protocol : 'unknown'));
        resolve('_plain:' + str);
        return;
      }
      try {
        var enc = new TextEncoder();
        var data = enc.encode(str);
        var p = global.crypto.subtle.digest('SHA-256', data);
        Promise.resolve(p).then(function (buf) {
          var bytes = new Uint8Array(buf);
          var hex = '';
          for (var i = 0; i < bytes.length; i++) {
            var h = bytes[i].toString(16);
            hex += (h.length === 1 ? '0' + h : h);
          }
          resolve(hex);
        }).catch(function () {
          console.warn('[Auth] SHA-256 计算异常，降级为明文存储。');
          resolve('_plain:' + str);
        });
      } catch (e) {
        console.warn('[Auth] SHA-256 初始化异常: ' + (e && e.message) + '，降级为明文存储。');
        resolve('_plain:' + str);
      }
    });
  }

  // 计算 pinHash 结果： { salt, hash }
  function hashPin(pin) {
    var salt = randomSalt(16);
    return sha256(salt + String(pin)).then(function (hash) {
      return { salt: salt, hash: hash };
    });
  }

  // 校验：比对输入 pin 与 已存储的 {salt, hash}
  // 兼容 pin_hash 字段存 "_plain:1234" 的降级格式（种子数据采用此格式）
  function verifyPin(pin, stored) {
    if (!stored) return Promise.resolve(false);
    var salt = stored.salt || '';
    var expected = stored.hash || '';
    // 先处理种子数据的降级格式：_plain:xxxx 直接存 pin_hash
    if (typeof expected === 'string' && expected.indexOf('_plain:') === 0) {
      return Promise.resolve(expected.substring(7) === String(pin));
    }
    // 若 stored 本身就是降级字符串（老 users 表兼容）
    if (typeof stored === 'string' && stored.indexOf('_plain:') === 0) {
      return Promise.resolve(stored.substring(7) === String(pin));
    }
    if (typeof stored === 'string') {
      return Promise.resolve(stored === String(pin));
    }
    return sha256(salt + String(pin)).then(function (actual) {
      if (actual === expected) return true;
      if (typeof actual === 'string' && actual.indexOf('_plain:') === 0) {
        return actual.substring(7) === String(pin);
      }
      return false;
    });
  }

  // ========== session（localStorage） ==========
  function readJSON(key, def) {
    try {
      var raw = global.localStorage.getItem(key);
      if (!raw) return def;
      return JSON.parse(raw);
    } catch (e) { return def; }
  }
  function writeJSON(key, val) {
    try { global.localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function getSession() { return readJSON(SESSION_KEY, null); }
  function setSession(u) { writeJSON(SESSION_KEY, u); }
  function clearSession() {
    try { global.localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  function _getAdapter() {
    if (StorageAdapter && typeof StorageAdapter.getInstance === 'function') {
      return StorageAdapter.getInstance();
    }
    return null;
  }

  // 同步获取 employees 列表（LocalAdapter 是同步的；异步适配器暂不支持）
  function _listEmployees() {
    var ad = _getAdapter();
    if (!ad) return [];
    var r = ad.list('employees');
    if (r && typeof r.then === 'function') return []; // 异步不支持
    return (r && r.items) || [];
  }

  function _findEmployeeByPhone(phone) {
    phone = String(phone || '').trim();
    var list = _listEmployees();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].phone || '') === phone) return list[i];
    }
    return null;
  }

  function _putEmployee(emp) {
    var ad = _getAdapter();
    if (!ad) return null;
    var r = ad.put('employees', emp);
    if (r && typeof r.then === 'function') return null;
    return r;
  }

  // ========== 演示账号初始化：写入 StorageAdapter.employees（若缺失）==========
  var DEMO_USERS = [
    { phone: '13800000000', name: '演示老板', role: 'boss', pin: '1234' },
    { phone: '13800000001', name: '李视光',   role: 'optometrist', pin: '1234' },
    { phone: '13800000002', name: '王前台',   role: 'reception',   pin: '1234' },
  ];

  /**
   * 确保演示用户存在于 StorageAdapter.employees 表。
   * 返回 Promise<{ok, created:[phone,...], skipped:[phone,...]}>
   * - 已存在于 employees 则复用，不再写入
   * - 不存在则根据 DEMO_USERS 定义写入（带降级 pin_hash，避免依赖 WebCrypto 时序）
   */
  function ensureDemoUsers() {
    return new Promise(function (resolve) {
      try {
        var ad = _getAdapter();
        if (!ad) { resolve({ ok: false, error: 'StorageAdapter 未就绪', created: [], skipped: [] }); return; }
        var created = [];
        var skipped = [];
        for (var i = 0; i < DEMO_USERS.length; i++) {
          var demo = DEMO_USERS[i];
          var exist = _findEmployeeByPhone(demo.phone);
          if (exist) { skipped.push(demo.phone); continue; }
          var newEmp = {
            phone: demo.phone,
            name: demo.name,
            role: demo.role,
            storeId: 'store_main',
            pin_salt: '',
            pin_hash: '_plain:' + demo.pin,
          };
          var r = _putEmployee(newEmp);
          if (r) created.push(demo.phone);
          else skipped.push(demo.phone);
        }
        resolve({ ok: true, created: created, skipped: skipped });
      } catch (e) {
        resolve({ ok: false, error: (e && e.message) ? e.message : String(e), created: [], skipped: [] });
      }
    });
  }

  // ========== 公开 API ==========
  function currentUser() {
    var s = getSession();
    if (!s || !s.phone) return null;
    var emp = _findEmployeeByPhone(s.phone);
    if (!emp) return null;
    return {
      id: emp.id, phone: emp.phone, name: emp.name, role: emp.role,
      storeId: emp.storeId, createdAt: emp.createdAt
    };
  }
  function isLoggedIn() { return !!currentUser(); }

  function login(phone, pin) {
    // 先确保演示用户（必要时补写 employees）
    return ensureDemoUsers().then(function () {
      var user = _findEmployeeByPhone(phone);
      if (!user) {
        return { ok: false, error: '账号不存在', user: null };
      }
      var stored = { salt: user.pin_salt, hash: user.pin_hash };
      return verifyPin(pin, stored).then(function (match) {
        if (!match) {
          return { ok: false, error: 'PIN 不正确', user: null };
        }
        var safeUser = {
          id: user.id, phone: user.phone, name: user.name, role: user.role,
          storeId: user.storeId, createdAt: user.createdAt
        };
        setSession({ phone: user.phone, loginAt: Date.now() });
        return { ok: true, error: null, user: safeUser };
      });
    });
  }

  function logout() {
    clearSession();
    return true;
  }

  /**
   * register({phone, pin, name, role}) 占位接口（Task3 员工管理会补）
   * 成功返回 {ok, user}，失败返回 {ok:false, error}
   */
  function register(payload) {
    payload = payload || {};
    var phone = String(payload.phone || '').trim();
    var pin = String(payload.pin || '');
    var name = String(payload.name || '').trim() || ('员工-' + phone.slice(-4));
    var role = ['boss', 'optometrist', 'reception', 'clerk', 'inventory'].indexOf(payload.role) >= 0 ? payload.role : 'clerk';
    if (!/^1\d{10}$/.test(phone)) {
      return Promise.resolve({ ok: false, error: '手机号格式不正确', user: null });
    }
    if (pin.length < 4) {
      return Promise.resolve({ ok: false, error: 'PIN 至少 4 位', user: null });
    }
    return ensureDemoUsers().then(function () {
      if (_findEmployeeByPhone(phone)) {
        return { ok: false, error: '该手机号已注册', user: null };
      }
      return hashPin(pin).then(function (hp) {
        var newEmp = {
          phone: phone, name: name, role: role,
          storeId: payload.storeId || 'store_main',
          pin_salt: hp.salt,
          pin_hash: hp.hash,
        };
        var r = _putEmployee(newEmp);
        if (!r) return { ok: false, error: '写入员工表失败', user: null };
        var safe = { id: r.id, phone: r.phone, name: r.name, role: r.role, storeId: r.storeId, createdAt: r.createdAt };
        return { ok: true, error: null, user: safe };
      });
    });
  }

  var Auth = {
    currentUser: currentUser,
    isLoggedIn: isLoggedIn,
    login: login,
    logout: logout,
    register: register,
    ensureDemoUsers: ensureDemoUsers,
    _internal: {
      sha256: sha256,
      hashPin: hashPin,
      verifyPin: verifyPin,
      canUseSubtle: canUseSubtle,
      _findEmployeeByPhone: _findEmployeeByPhone,
    }
  };

  global.Auth = Auth;
})(typeof window !== 'undefined' ? window : this);
