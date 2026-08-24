/**
 * pages/me-accounts.js —— 账号管理页面
 * 暴露 window.Pages.meAccounts(container)
 * 依赖顺序：storage/adapter.js → services/auth.js → services/roles.js → services/account.js → pages/me-accounts.js
 * 本模块只负责渲染到 container；不绑定路由。
 * 同时暴露 Pages.meAccounts.smoke() 用于 TR3.2 自验。
 */
(function (global) {
  'use strict';

  var Account = global.Account;
  var Auth = global.Auth;
  var Roles = global.Roles;
  var Recycle = global.Recycle;

  function _fmtTime(ts) {
    if (!ts) return '-';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return String(ts);
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function _on(container, event, selector, handler) {
    container.addEventListener(event, function (ev) {
      var target = ev.target;
      while (target && target !== container) {
        if (target.matches && target.matches(selector)) {
          handler.call(target, ev, target);
          return;
        }
        target = target.parentNode;
      }
    });
  }

  function _escape(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function _roleName(roleKey) {
    if (!Roles) return roleKey;
    var info = Roles.listOf(roleKey);
    return info ? info.roleName : roleKey;
  }

  /**
   * 渲染账号管理页面
   * @param {HTMLElement} container
   */
  function meAccounts(container) {
    if (!container) return;
    container.innerHTML = '';

    var root = document.createElement('div');
    root.className = 'oerp-accounts-wrap';
    root.innerHTML = [
      '<div class="oerp-perm-block" style="padding:12px 16px;background:#f0f9ff;border-bottom:1px solid #e0f2fe;"></div>',
      '<div class="oerp-create-form" style="padding:12px 16px;border-bottom:1px solid #eee;background:#fcfcfc;"></div>',
      '<div class="oerp-accounts-list" style="padding:12px 16px;"></div>',
    ].join('');
    container.appendChild(root);

    var permEl = root.querySelector('.oerp-perm-block');
    var formEl = root.querySelector('.oerp-create-form');
    var listEl = root.querySelector('.oerp-accounts-list');

    function renderPermBlock() {
      var u = Auth ? Auth.currentUser() : null;
      if (!u) {
        permEl.innerHTML = '<div style="color:#666;">（未登录）</div>';
        return;
      }
      var info = Roles ? Roles.listOf(u.role) : null;
      if (!info) {
        permEl.innerHTML = '<div><strong>' + _escape(u.name) + '</strong> · 角色：' + _escape(u.role) + '</div>';
        return;
      }
      var cardsHtml = (info.cards || []).map(function (c) {
        return '<span style="display:inline-block;padding:2px 8px;background:#fff;border:1px solid #bae6fd;border-radius:4px;margin:2px 4px 2px 0;font-size:12px;">' + _escape(c.label) + '</span>';
      }).join('');
      var routesHtml = (info.routeLabels || []).map(function (r) {
        return '<li style="font-size:12px;color:#475569;">' + _escape(r) + '</li>';
      }).join('');
      permEl.innerHTML = [
        '<div style="margin-bottom:6px;">',
        '  <strong style="font-size:15px;">' + _escape(u.name) + '</strong>',
        '  <span style="margin-left:8px;padding:2px 8px;background:#2563eb;color:#fff;border-radius:4px;font-size:12px;">' + _escape(info.roleName) + '</span>',
        '</div>',
        '<div style="font-size:12px;color:#64748b;margin-bottom:4px;">可访问功能：</div>',
        '<div style="margin-bottom:6px;">' + (cardsHtml || '<span style="color:#94a3b8;font-size:12px;">（无）</span>') + '</div>',
        '<div style="font-size:12px;color:#64748b;margin-bottom:2px;">可访问路由前缀：</div>',
        '<ul style="margin:0;padding-left:18px;">' + (routesHtml || '<li style="font-size:12px;color:#94a3b8;">（无）</li>') + '</ul>'
      ].join('');
    }

    function renderCreateForm() {
      var rolesDef = Account ? Account.roles() : {};
      var opts = [];
      for (var k in rolesDef) if (Object.prototype.hasOwnProperty.call(rolesDef, k)) {
        opts.push('<option value="' + _escape(k) + '">' + _escape(rolesDef[k].name || k) + '</option>');
      }
      formEl.innerHTML = [
        '<h3 style="margin:0 0 8px 0;font-size:15px;">新增员工</h3>',
        '<form class="oerp-account-create" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">',
        '  <input type="tel" name="phone" placeholder="手机号（11 位）" required style="padding:6px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:13px;min-width:160px;">',
        '  <input type="text" name="name" placeholder="姓名" style="padding:6px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:13px;min-width:120px;">',
        '  <select name="role" style="padding:6px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:13px;">',
        opts.join(''),
        '  </select>',
        '  <input type="text" name="storeId" placeholder="门店（默认 store_main）" value="store_main" style="padding:6px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:13px;min-width:140px;">',
        '  <input type="password" name="pin" placeholder="PIN（≥4 位）" required minlength="4" style="padding:6px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:13px;min-width:140px;">',
        '  <button type="submit" style="padding:6px 16px;background:#2563eb;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;">创建</button>',
        '  <span class="oerp-create-msg" style="font-size:12px;"></span>',
        '</form>'
      ].join('');

      var form = formEl.querySelector('.oerp-account-create');
      var msg = formEl.querySelector('.oerp-create-msg');
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var fd = new FormData(form);
        var payload = {
          phone: (fd.get('phone') || '').toString().trim(),
          name: (fd.get('name') || '').toString().trim(),
          role: (fd.get('role') || '').toString().trim(),
          storeId: (fd.get('storeId') || 'store_main').toString().trim(),
          pin: (fd.get('pin') || '').toString()
        };
        msg.style.color = '#666';
        msg.textContent = '创建中…';
        if (!Account) { msg.style.color = '#c00'; msg.textContent = 'Account 服务未就绪'; return; }
        Account.create(payload).then(function (r) {
          if (!r.ok) {
            msg.style.color = '#c00';
            msg.textContent = '失败：' + (r.error || '未知错误');
            return;
          }
          msg.style.color = '#0b7a40';
          msg.textContent = '创建成功：' + (r.user && r.user.name ? r.user.name : r.user && r.user.phone || '');
          form.reset();
          form.elements['storeId'].value = 'store_main';
          renderList();
        }).catch(function (e) {
          msg.style.color = '#c00';
          msg.textContent = '异常：' + (e && e.message ? e.message : String(e));
        });
      });
    }

    function renderList() {
      var rolesDef = Account ? Account.roles() : {};
      var roleOptsMap = {};
      for (var rk in rolesDef) if (Object.prototype.hasOwnProperty.call(rolesDef, rk)) {
        roleOptsMap[rk] = rolesDef[rk].name || rk;
      }

      var res = Account ? Account.list({ pageSize: 100 }) : { ok: false, items: [], total: 0, error: 'Account 未就绪' };
      if (!res.ok) {
        listEl.innerHTML = '<div style="color:#c00;padding:16px;">加载失败：' + _escape(res.error || '') + '</div>';
        return;
      }
      var items = res.items || [];
      if (!items.length) {
        listEl.innerHTML = '<div style="padding:24px;text-align:center;color:#999;">暂无员工</div>';
        return;
      }

      var currentUid = Auth && Auth.currentUser() ? String(Auth.currentUser().id) : '';
      var head = [
        '<div style="overflow-x:auto;">',
        '<table style="width:100%;border-collapse:collapse;font-size:13px;">',
        '<thead><tr style="background:#f8fafc;">',
        '<th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">姓名</th>',
        '<th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">手机号</th>',
        '<th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">角色</th>',
        '<th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">门店</th>',
        '<th style="padding:8px;border:1px solid #e2e8f0;text-align:left;">创建时间</th>',
        '<th style="padding:8px;border:1px solid #e2e8f0;text-align:center;">操作</th>',
        '</tr></thead><tbody>'
      ].join('');
      var body = '';
      for (var i = 0; i < items.length; i++) {
        var e = items[i];
        var isSelf = currentUid && String(e.id) === currentUid;
        var roleOptions = '';
        for (var r2 in roleOptsMap) if (Object.prototype.hasOwnProperty.call(roleOptsMap, r2)) {
          var sel = (Roles ? Roles.normalizeRole(e.role) : e.role) === r2 ? ' selected' : '';
          roleOptions += '<option value="' + _escape(r2) + '"' + sel + '>' + _escape(roleOptsMap[r2]) + '</option>';
        }
        body += [
          '<tr data-id="' + _escape(e.id) + '"' + (isSelf ? ' style="background:#eff6ff;"' : '') + '>',
          '<td style="padding:8px;border:1px solid #e2e8f0;">',
          '  <input type="text" class="oerp-acc-name" value="' + _escape(e.name || '') + '" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:4px;font-size:13px;width:120px;">',
          (isSelf ? ' <span style="color:#2563eb;font-size:11px;">（当前）</span>' : ''),
          '</td>',
          '<td style="padding:8px;border:1px solid #e2e8f0;">' + _escape(e.phone) + '</td>',
          '<td style="padding:8px;border:1px solid #e2e8f0;">',
          '  <select class="oerp-acc-role" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:4px;font-size:13px;">' + roleOptions + '</select>',
          '</td>',
          '<td style="padding:8px;border:1px solid #e2e8f0;">',
          '  <input type="text" class="oerp-acc-store" value="' + _escape(e.storeId || '') + '" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:4px;font-size:13px;width:110px;">',
          '</td>',
          '<td style="padding:8px;border:1px solid #e2e8f0;color:#64748b;">' + _fmtTime(e.createdAt) + '</td>',
          '<td style="padding:8px;border:1px solid #e2e8f0;text-align:center;white-space:nowrap;">',
          '  <button type="button" class="oerp-acc-save" data-id="' + _escape(e.id) + '" style="padding:4px 10px;background:#2563eb;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;">保存</button>',
          '  <button type="button" class="oerp-acc-del" data-id="' + _escape(e.id) + '"',
          (isSelf ? ' disabled style="padding:4px 10px;background:#e5e7eb;color:#9ca3af;border:none;border-radius:4px;font-size:12px;"' :
            ' style="padding:4px 10px;background:#ef4444;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:12px;margin-left:4px;"'),
          '>软删除</button>',
          '</td></tr>'
        ].join('');
      }
      var tail = '</tbody></table></div>';
      listEl.innerHTML = head + body + tail;
    }

    // 保存按钮
    _on(root, 'click', '.oerp-acc-save', function (ev, btn) {
      var id = btn.getAttribute('data-id');
      var tr = btn.closest('tr[data-id]');
      if (!tr) return;
      var name = tr.querySelector('.oerp-acc-name').value;
      var role = tr.querySelector('.oerp-acc-role').value;
      var storeId = tr.querySelector('.oerp-acc-store').value;
      var ok2 = window.confirm('确认保存对该员工的修改？\n姓名：' + name + '\n角色：' + _roleName(role) + '\n门店：' + storeId);
      if (!ok2) return;
      var r = Account.update(id, { name: name, role: role, storeId: storeId });
      if (r && r.ok) {
        alert('保存成功');
        renderPermBlock(); // 若修改的是自己，权限说明也要刷新
        renderList();
      } else {
        alert('保存失败：' + ((r && r.error) ? r.error : '未知错误'));
      }
    });

    // 软删除按钮
    _on(root, 'click', '.oerp-acc-del', function (ev, btn) {
      if (btn.disabled) return;
      var id = btn.getAttribute('data-id');
      var tr = btn.closest('tr[data-id]');
      var name = tr ? (tr.querySelector('.oerp-acc-name').value || '') : '';
      var ok3 = window.confirm('确定要软删除该员工吗？\n姓名：' + name + '\n\n软删除后可在回收站恢复。');
      if (!ok3) return;
      var r2 = Account.remove(id);
      if (r2 && r2.ok) {
        alert('已移入回收站');
        renderList();
      } else {
        alert('删除失败：' + ((r2 && r2.error) ? r2.error : '未知错误'));
      }
    });

    renderPermBlock();
    renderCreateForm();
    renderList();
  }

  // ================ Smoke 自验函数（TR3.2） ================
  /**
   * Pages.meAccounts.smoke()
   * TR3.2 rule：
   *   Account.create 创建一新员工后，
   *   Recycle.bin(['employees']).items 出现其软删记录 当且仅当 调用了 Account.remove(id)；
   *   随后 Recycle.restore('employees', id) 列表恢复。
   * 返回 Promise<{ok:boolean, log:string[], error?:string}>
   */
  async function smoke() {
    var log = [];
    try {
      if (!Account || !Recycle || !Roles) {
        throw new Error('依赖的服务未就绪（Account/Recycle/Roles）');
      }
      log.push('[TR3.2] 开始');

      // 1. 准备依赖：确保演示账号（让 StorageAdapter/employees 至少有记录）
      if (Auth && typeof Auth.ensureDemoUsers === 'function') {
        var init = await Auth.ensureDemoUsers();
        log.push('[TR3.2] ensureDemoUsers: ok=' + init.ok +
          (init.created && init.created.length ? ' created=' + init.created.join(',') : '') +
          (init.skipped && init.skipped.length ? ' skipped=' + init.skipped.join(',') : ''));
      }

      // 2. 生成一个唯一手机号，避免冲突
      var phone = '139' + String(10000000 + Math.floor(Math.random() * 89999999));
      var payload = { phone: phone, name: 'TR32测试员工', role: 'warehouse', pin: '5678' };
      log.push('[TR3.2] 将创建员工 phone=' + phone);

      // 3. 创建员工
      var createRes = await Account.create(payload);
      if (!createRes.ok) throw new Error('Account.create 失败：' + (createRes.error || ''));
      var userId = createRes.user.id;
      log.push('[TR3.2] Account.create OK, user.id=' + userId + ', role=' + createRes.user.role);

      // 4. 创建后立即查回收站：不应有软删记录
      var binBefore = Recycle.bin(['employees']);
      var foundBefore = (binBefore.items || []).filter(function (x) { return x.id === userId; }).length;
      log.push('[TR3.2] 创建后立即 Recycle.bin([employees]) 命中该 id 数量：' + foundBefore + '（期望值 0）');
      if (foundBefore !== 0) {
        throw new Error('创建员工后回收站立刻出现该记录，不符合「仅当 remove 调用后出现」');
      }

      // 5. 调用 Account.remove 软删除
      var removeRes = Account.remove(userId);
      log.push('[TR3.2] Account.remove(id=' + userId + ') => ok=' + (removeRes && removeRes.ok) +
        (removeRes && removeRes.error ? ' error=' + removeRes.error : ''));
      if (!removeRes.ok) throw new Error('Account.remove 失败：' + (removeRes.error || ''));

      // 6. 删除后查回收站：必须出现
      var binAfter = Recycle.bin(['employees']);
      var foundAfter = (binAfter.items || []).filter(function (x) { return x.id === userId; });
      log.push('[TR3.2] remove 后 Recycle.bin([employees]) 命中该 id 数量：' + foundAfter.length + '（期望值 1）');
      if (foundAfter.length !== 1) {
        throw new Error('remove 后回收站没有出现该员工的软删记录（数量=' + foundAfter.length + '）');
      }

      // 7. 员工列表正常查询（不含软删）应找不到
      var listAfterDel = Account.list({ q: phone });
      var inActive = (listAfterDel.items || []).filter(function (x) { return x.id === userId; }).length;
      log.push('[TR3.2] remove 后 Account.list 命中该 id（不含软删）数量：' + inActive + '（期望值 0）');
      if (inActive !== 0) throw new Error('软删后员工活跃列表仍出现该员工');

      // 8. 恢复
      var restoreRes = Recycle.restore('employees', userId);
      log.push('[TR3.2] Recycle.restore(employees, ' + userId + ') => ' + restoreRes + '（期望值 true）');
      if (restoreRes !== true) throw new Error('Recycle.restore 返回值非 true');

      // 9. 恢复后：回收站不再含该记录；活跃列表含该记录
      var binRestore = Recycle.bin(['employees']);
      var foundRestore = (binRestore.items || []).filter(function (x) { return x.id === userId; }).length;
      log.push('[TR3.2] restore 后 Recycle.bin([employees]) 命中该 id 数量：' + foundRestore + '（期望值 0）');
      if (foundRestore !== 0) throw new Error('恢复后回收站仍有该记录');

      var listRestore = Account.list({ q: phone });
      var activeRestore = (listRestore.items || []).filter(function (x) { return x.id === userId; });
      log.push('[TR3.2] restore 后 Account.list 命中该 id 数量：' + activeRestore.length + '（期望值 1）');
      if (activeRestore.length !== 1) throw new Error('恢复后活跃列表未出现该员工');

      // 10. 清理：将该员工再次软删，然后物理清理（purgeOlderThan(0)）；避免污染后续测试
      try {
        Account.remove(userId);
        var purgeRes = Recycle.purgeOlderThan(0);
        log.push('[TR3.2] 清理：purgeOlderThan(0) => purged=' + (purgeRes && purgeRes.purged));
      } catch (e) {
        log.push('[TR3.2] 清理步骤异常（非致命）：' + (e && e.message ? e.message : String(e)));
      }

      log.push('[TR3.2] 全部通过 ✓');
      return { ok: true, log: log };
    } catch (e) {
      log.push('[TR3.2] 失败 ✗：' + (e && e.message ? e.message : String(e)));
      return { ok: false, log: log, error: (e && e.message ? e.message : String(e)) };
    }
  }

  // 挂载
  global.Pages = global.Pages || {};
  global.Pages.meAccounts = meAccounts;
  global.Pages.meAccounts.smoke = smoke;

})(typeof window !== 'undefined' ? window : this);
