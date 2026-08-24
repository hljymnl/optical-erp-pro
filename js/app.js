/**
 * app.js —— SPA 入口（hashchange 路由 + 登录保护 + 页面占位渲染）
 * 依赖顺序：ui.js → storage/adapter.js → services/auth.js → app.js
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Auth = global.Auth;

  // ========== 底部 4 Tab 对应的前缀（用于 tabbar 高亮） ==========
  var TAB_ROUTES = ['dashboard', 'features', 'stats', 'me'];

  // ========== 工具：解析当前 hash ==========
  function parseHash() {
    var raw = global.location.hash || '';
    if (raw.indexOf('#') === 0) raw = raw.slice(1);
    if (raw.indexOf('?') >= 0) raw = raw.slice(0, raw.indexOf('?'));
    if (!raw) raw = '/';
    if (raw[0] !== '/') raw = '/' + raw;
    var parts = raw.split('/').filter(Boolean); // 去掉空
    return {
      path: '/' + parts.join('/'),
      name: parts[0] || '',
      sub: parts.slice(1) // 后面的段（含 :id）
    };
  }

  // ========== 页面渲染：占位函数（Task 3 起会拆分 pages/*.js） ==========
  var $view = null;

  function empty(title, sub, icon) {
    return UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'empty' }, [
        UI.el('div', { class: 'empty-icon' }, icon || '📄'),
        UI.el('div', { class: 'empty-title' }, title || '页面开发中'),
        UI.el('div', { class: 'empty-sub' }, sub || '该功能将在后续任务中逐步完善')
      ])
    ]);
  }

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  // ======= 登录页 =======
  function renderLogin(params) {
    var phoneInput = UI.el('input', {
      class: 'form-input', type: 'tel', id: 'loginPhone',
      placeholder: '请输入 11 位手机号', maxlength: '11', value: params.phone || '13800000000',
      autocomplete: 'username'
    });
    var pinInput = UI.el('input', {
      class: 'form-input', type: 'password', id: 'loginPin',
      placeholder: '请输入 4 位 PIN', maxlength: '8', value: params.pin || '1234',
      autocomplete: 'current-password', inputmode: 'numeric'
    });
    var submitBtn = UI.el('button', {
      class: 'btn btn-primary btn-block', id: 'loginSubmitBtn', type: 'button'
    }, '登录');

    var form = UI.el('form', { class: 'form', attrs: { autocomplete: 'on', novalidate: 'novalidate' } }, [
      UI.el('div', { class: 'form-item' }, [
        UI.el('label', { class: 'form-label', attrs: { for: 'loginPhone' } }, '手机号'),
        phoneInput,
        UI.el('div', { class: 'form-tip' }, '演示账号：13800000000')
      ]),
      UI.el('div', { class: 'form-item' }, [
        UI.el('label', { class: 'form-label', attrs: { for: 'loginPin' } }, 'PIN 码'),
        pinInput,
        UI.el('div', { class: 'form-tip' }, '演示 PIN：1234')
      ]),
      UI.el('div', { class: 'form-item', style: { marginTop: '0.4rem' } }, [submitBtn]),
      UI.el('div', { class: 'login-tip' },
        '提示：首次登录会自动写入演示账号；PIN 优先使用 SHA-256(salt+PIN) 存储，非 https 环境将自动降级。')
    ]);

    form.addEventListener('submit', function (e) { e.preventDefault(); doLogin(); });
    submitBtn.addEventListener('click', doLogin);

    function doLogin() {
      var phone = String(phoneInput.value || '').trim();
      var pin = String(pinInput.value || '').trim();
      if (!/^1\d{10}$/.test(phone)) { UI.toast('请输入正确的 11 位手机号', 'warning'); phoneInput.focus(); return; }
      if (!pin || pin.length < 4) { UI.toast('PIN 至少 4 位', 'warning'); pinInput.focus(); return; }
      submitBtn.disabled = true;
      submitBtn.textContent = '登录中...';
      Auth.login(phone, pin).then(function (r) {
        submitBtn.disabled = false;
        submitBtn.textContent = '登录';
        if (!r || !r.ok) {
          UI.toast((r && r.error) ? r.error : '登录失败', 'danger');
          return;
        }
        UI.toast('登录成功：' + r.user.name, 'success');
        syncUserChip();
        global.location.hash = '#/dashboard';
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = '登录';
        UI.toast('登录异常：' + (err && err.message ? err.message : '未知错误'), 'danger');
      });
    }

    // 注册入口（占位）
    var registerHint = UI.el('div', { class: 'login-register-hint' }, [
      '还没有账号？',
      UI.el('a', { href: '#/register', onclick: function (e) {
        e.preventDefault();
        UI.toast('注册入口占位，将在员工管理中完善', 'warning');
      } }, '点此申请注册')
    ]);

    var wrap = UI.el('div', { class: 'login-wrap' }, [
      UI.el('div', { class: 'login-logo' }, '👁️'),
      UI.el('div', { class: 'login-title' }, '眼视光中心 ERP'),
      UI.el('div', { class: 'login-sub' }, '验光 / 开单 / 库存 / 经营分析，一站搞定'),
      form,
      registerHint
    ]);
    return wrap;
  }

  // ======= 路由渲染委托：若 Pages 存在则委托；否则回退占位 =======
  function delegate(container, fnName) {
    var args = Array.prototype.slice.call(arguments, 2);
    var Pages = global.Pages || {};
    if (typeof Pages[fnName] === 'function') {
      try {
        var out = Pages[fnName].apply(Pages, [container].concat(args));
        return out == null ? [] : out;
      } catch (e) {
        return UI.el('div', { class: 'notfound' }, [
          UI.el('div', { class: 'notfound-code' }, '渲染错误'),
          UI.el('div', { class: 'notfound-text' }, e && e.message ? e.message : String(e))
        ]);
      }
    }
    // 回退：写占位内容到 container
    var fallback = empty(fnName + ' 页面开发中', '路由已接入，业务页面将在后续任务补齐');
    container.appendChild(fallback);
    return [];
  }

  // ======= Dashboard =======
  function renderDashboard() {
    var container = UI.el('div', { class: 'page-wrap' });
    var Pages = global.Pages;
    if (Pages && typeof Pages.dashboard === 'function') {
      try { Pages.dashboard(container); } catch (e) {
        container.appendChild(UI.el('div', { class: 'card' }, [
          UI.el('div', { class: 'card-title' }, 'Dashboard 渲染异常'),
          UI.el('div', { class: 'card-subtitle' }, e && e.message ? e.message : String(e))
        ]));
      }
      return container;
    }
    // 回退旧占位骨架
    var user = Auth.currentUser() || { name: '用户' };
    var hour = new Date().getHours();
    var greet = hour < 6 ? '凌晨好' : hour < 12 ? '上午好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    var stats = UI.el('div', { class: 'stat-grid' }, [
      statCard('¥0', '今日营收', 'is-primary', '￥'),
      statCard('0', '今日订单', 'is-success', '📋'),
      statCard('0', '待取镜', 'is-warning', '🔎'),
      statCard('0', '库存预警', 'is-danger', '⚠️')
    ]);
    var features = UI.el('div', {}, [
      UI.el('div', { class: 'section-title' }, ['常用功能', UI.el('a', { class: 'link-more', href: '#/features' }, '全部 →')]),
      UI.el('div', { class: 'feature-grid' }, [
        featureEntry('customer', '👥', '客户'),
        featureEntry('optometry', '🔬', '验光'),
        featureEntry('order', '📋', '开单'),
        featureEntry('inventory', '📦', '库存'),
        featureEntry('purchase', '🛒', '采购'),
        featureEntry('stats', '📊', '统计'),
      ])
    ]);
    var card = UI.el('div', { class: 'card' }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.6rem' } }, [
        UI.el('div', { class: 'menu-icon' }, '👋'),
        UI.el('div', null, [
          UI.el('div', { class: 'card-title', style: { marginBottom: '2px' } }, greet + '，' + user.name),
          UI.el('div', { class: 'card-subtitle', style: { marginBottom: 0 } },
            (user.role ? '角色：' + roleLabel(user.role) + ' · ' : '') + new Date().toLocaleDateString('zh-CN'))
        ])
      ])
    ]);
    return [pageTitle('首页', '今日经营概览与快捷入口'), card, stats, features];
  }
  function statCard(val, label, cls, icon) {
    return UI.el('div', { class: 'stat-card ' + (cls || '') }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } }, [
        UI.el('div', { class: 'stat-value' }, val),
        UI.el('span', { style: { fontSize: '1.1rem' } }, icon || '')
      ]),
      UI.el('div', { class: 'stat-label' }, label)
    ]);
  }
  function featureEntry(route, icon, label) {
    var hrefMap = {
      customer: '#/customer/customers',
      optometry: '#/optometry/list',
      order: '#/order/list',
      inventory: '#/inventory/list',
      purchase: '#/purchase/list',
      stats: '#/stats',
    };
    return UI.el('a', {
      class: 'feature-entry',
      href: hrefMap[route] || '#/features'
    }, [
      UI.el('div', { class: 'feature-icon' }, icon),
      UI.el('div', { class: 'feature-label' }, label)
    ]);
  }
  function roleLabel(role) {
    return { boss: '老板', manager: '店长', optometrist: '验光师',
             receptionist: '前台', reception: '前台', clerk: '店员',
             warehouse: '库管', inventory: '库管' }[role] || role;
  }

  // ======= 功能菜单页 =======
  function renderFeatures() {
    var container = UI.el('div', { class: 'page-wrap' });
    var Pages = global.Pages;
    if (Pages && typeof Pages.features === 'function') {
      try { Pages.features(container); return container; } catch (e) {}
    }
    // 回退：旧分组菜单骨架
    var groups = [
      { title: '客户管理', items: [
        { icon: '👥', label: '客户列表', sub: '查看所有客户资料', href: '#/customer/customers' },
        { icon: '➕', label: '新增客户', sub: '录入新客户档案', href: '#/customer/form' },
        { icon: '👁️', label: '客户详情', sub: '按客户 ID', href: '#/customer/detail' }
      ]},
      { title: '验光流程', items: [
        { icon: '🔬', label: '验光记录', sub: '历史验光单列表', href: '#/optometry/list' },
        { icon: '✍️', label: '新开验光', sub: '为客户录入验光数据', href: '#/optometry/form' }
      ]},
      { title: '订单与销售', items: [
        { icon: '📋', label: '订单列表', sub: '销售订单查询', href: '#/order/list' },
        { icon: '🧾', label: '新增订单', sub: '开单/收银/取镜', href: '#/order/form' }
      ]},
      { title: '库存与采购', items: [
        { icon: '📦', label: '库存列表', sub: '镜架/镜片/护理', href: '#/inventory/list' },
        { icon: '⚖️', label: '库存调整', sub: '盘点/出入库', href: '#/inventory/adjust' },
        { icon: '🛒', label: '采购单', sub: '进货登记', href: '#/purchase/list' },
        { icon: '📥', label: '新增采购', sub: '新建采购订单', href: '#/purchase/form' }
      ]},
      { title: '员工 & 系统', items: [
        { icon: '👥', label: '员工账号', sub: '管理员工与角色', href: '#/me/accounts' },
        { icon: '🗑️', label: '回收站', sub: '软删数据恢复', href: '#/me/trash' },
        { icon: '🧰', label: '视光工具箱', sub: '10 款辅助工具', href: '#/tools' }
      ]}
    ];
    var head = pageTitle('功能', '按模块分类的全部业务入口');
    container.appendChild(head);
    groups.forEach(function (g) {
      container.appendChild(UI.el('div', { class: 'section-title' }, g.title));
      var items = g.items.map(function (it) {
        return UI.el('a', { class: 'menu-item', href: it.href }, [
          UI.el('div', { class: 'menu-item-left' }, [
            UI.el('div', { class: 'menu-icon' }, it.icon),
            UI.el('div', null, [
              UI.el('div', { class: 'menu-title' }, it.label),
              UI.el('div', { class: 'menu-sub' }, it.sub)
            ])
          ]),
          UI.el('span', { class: 'menu-arrow' }, '›')
        ]);
      });
      container.appendChild(UI.el('div', { class: 'menu-list' }, items));
    });
    return container;
  }

  // ======= 统计 =======
  function renderStats(sub) {
    var which = sub && sub[0] ? sub.join('/') : '总览';
    return [
      pageTitle('统计 · ' + which, '后续任务将接入真实经营数据'),
      UI.el('div', { class: 'stat-grid' }, [
        statCard('¥0', '本月营收', 'is-primary', '￥'),
        statCard('0', '本月订单', 'is-success', '📋'),
        statCard('0', '新增客户', 'is-warning', '👥'),
        statCard('0', '客单价', 'is-danger', '💹')
      ]),
      empty('报表组件开发中', '将提供营收、订单、验光、库存、员工业绩等报表')
    ];
  }

  // ======= 我的 =======
  function renderMe() {
    var u = Auth.currentUser() || { name: '未登录', phone: '-', role: 'guest' };
    var headCard = UI.el('div', { class: 'card' }, [
      UI.el('div', { style: { display: 'flex', alignItems: 'center', gap: '0.8rem' } }, [
        UI.el('div', { style: [
          'width:56px;height:56px;border-radius:50%;',
          'background:var(--primary-soft);color:var(--primary);',
          'display:inline-flex;align-items:center;justify-content:center;font-size:1.5rem;'
        ].join('') }, '👤'),
        UI.el('div', { style: { flex: '1', minWidth: '0' } }, [
          UI.el('div', { style: { fontSize: '1.1rem', fontWeight: '600' } }, u.name),
          UI.el('div', { class: 'card-subtitle', style: { marginBottom: '0.2rem' } }, u.phone || ''),
          UI.el('div', { class: 'card-subtitle', style: { marginBottom: 0, fontSize: '0.78rem' } },
            '角色：' + roleLabel(u.role))
        ])
      ])
    ]);

    var menuList = UI.el('div', { class: 'menu-list' }, [
      itemLink('💳', '会员中心', '储值/积分/等级规则', '#/member/index'),
      itemLink('📅', '预约管理', '客户预约与到店', '#/appointment/list'),
      itemLink('🗂️', '基础数据', '商品/门店/员工/供应商', '#/base/index'),
      itemLink('🧰', '视光工具箱', '10 款辅助工具 / AI 助手', '#/tools/index'),
      itemLink('⚙️', '系统设置', '主题、字号、默认门店、导入导出', '#/me/settings'),
      itemLink('🏪', '门店选择', '当前门店占位', '#/features', function (e) { e.preventDefault(); UI.toast('门店选择已在首页顶栏下拉切换', 'info'); }),
      itemLink('👥', '员工账号', '角色权限管理', '#/me/accounts'),
      itemLink('🔐', '修改 PIN', '员工管理内提供', '#/me/accounts', function (e) { e.preventDefault(); UI.toast('请在「员工账号」里编辑', 'warning'); }),
      itemLink('🗑️', '回收站', '软删除记录恢复', '#/me/trash'),
      itemLink('📖', '关于 ERP', '眼视光中心 · 爱眼城眼镜 v1.0', '#/features', function (e) { e.preventDefault(); UI.confirm('眼视光中心 ERP v1.0\n已接入：客户/验光/订单/库存/账号/AI 五模块\n目标：复制参考系统并增强 AI 智能版块\n确认没问题？'); })
    ]);

    var logoutBtn = UI.el('button', {
      class: 'btn btn-danger btn-block',
      onclick: function () {
        UI.confirm('确定退出登录？').then(function (yes) {
          if (!yes) return;
          Auth.logout();
          syncUserChip();
          UI.toast('已退出登录', 'success');
          global.location.hash = '#/login';
        });
      }
    }, '退出登录');

    return [
      pageTitle('我的', '账号与系统配置入口'),
      headCard,
      UI.el('div', { style: { height: '0.8rem' } }),
      menuList,
      UI.el('div', { style: { height: '1.2rem' } }),
      logoutBtn
    ];
  }
  function itemLink(icon, title, sub, href, onClick) {
    return UI.el('a', {
      class: 'menu-item',
      href: href || 'javascript:;',
      onclick: onClick || null
    }, [
      UI.el('div', { class: 'menu-item-left' }, [
        UI.el('div', { class: 'menu-icon' }, icon),
        UI.el('div', null, [
          UI.el('div', { class: 'menu-title' }, title),
          UI.el('div', { class: 'menu-sub' }, sub)
        ])
      ]),
      UI.el('span', { class: 'menu-arrow' }, '›')
    ]);
  }

  // ======= 子页占位 =======
  function genericPage(title, sub, icon) {
    return [pageTitle(title, sub), empty(title + ' 开发中', sub || '占位页面，后续任务补充', icon)];
  }

  // ========== 路由表 ==========
  // 规则：renderer( sub:[string,...], params:{...} ) => Node | Node[]
  // 备注：customer/customers 是为兼容老链接；真正列表页入口为 customer/list
  var routes = {
    login: { public: true, render: function () { return renderLogin({}); } },
    dashboard: { render: renderDashboard },
    features: { render: renderFeatures },
    stats: { render: function (sub) { return renderStats(sub); } },
    me: { render: renderMe },
    customer: {
      customers: function () {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'customerList');
        return c;
      },
      list: function () {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'customerList');
        return c;
      },
      form: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'customerForm', sub[0] || '');
        return c;
      },
      detail: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'customerDetail', sub[0] || '');
        return c;
      }
    },
    optometry: {
      list: function () { var c = UI.el('div', { class: 'page-wrap' }); delegate(c, 'optometryList'); return c; },
      form: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        // sub: [id?] 或 [customerId] 用参数名通过 hash query 传；这里统一: 若无 / 长度 1 则按 id 优先
        delegate(c, 'optometryForm', sub[0] || '', '');
        return c;
      },
      detail: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'optometryDetail', sub[0] || '');
        return c;
      }
    },
    order: {
      list: function () { var c = UI.el('div', { class: 'page-wrap' }); delegate(c, 'orderList'); return c; },
      form: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'orderForm', sub[0] || '', sub[1] || '');
        return c;
      },
      detail: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'orderDetail', sub[0] || '');
        return c;
      }
    },
    inventory: {
      list: function () { var c = UI.el('div', { class: 'page-wrap' }); delegate(c, 'inventoryList'); return c; },
      adjust: function (sub) {
        var c = UI.el('div', { class: 'page-wrap' });
        delegate(c, 'inventoryAdjust', sub[0] || '');
        return c;
      }
    },
    purchase: {
      list: function () { return genericPage('采购单列表', '供应商进货与到货(Task11)', '🛒'); },
      form: function (sub) {
        var id = sub[0] || '';
        return genericPage(id ? '编辑采购' : '新增采购', id ? '采购单 ID：' + id : '按供应商下单进货(Task11)', '📥');
      }
    },
    appointment: {
      list: function () { return genericPage('预约列表', '客户预约与到店签到(Task8)', '📅'); },
      form: function () { return genericPage('新增预约', '选择客户、项目、验光师与时间(Task8)', '➕'); }
    },
    member: {
      index: function () { return genericPage('会员中心', '储值/积分/等级(Task9)', '💳'); }
    },
    base: {
      index: function () { return genericPage('基础数据', '商品/门店/员工/供应商/镜片二维表配置(Task12)', '🗂️'); }
    },
    tools: {
      index: function () { return genericPage('视光工具箱', '10 入口 / 4 款已可用(Task15)', '🧰'); }
    }
  };
  // me/settings, me/trash, me/accounts 直接挂在 me 下
  routes.me.settings = function () {
    var head = pageTitle('系统设置', '主题 / 字号 / 默认门店 / 数据导入导出');

    // 导入导出卡（Task 2.4 先打通入口，Task 16 再美化）
    var storageInfo = '';
    try {
      var bytes = encodeURIComponent(JSON.stringify(localStorage)).length;
      storageInfo = '（本地占用约 ' + (bytes / 1024).toFixed(1) + ' KB）';
    } catch (e) {}
    var dataCardTitle = UI.el('div', { class: 'section-title' }, '数据备份 / 恢复' + storageInfo);
    var exportBtn = UI.el('button', {
      class: 'btn btn-primary',
      style: { marginRight: '0.5rem', marginBottom: '0.4rem' },
      onclick: function () {
        if (!global.Backup || !global.Backup.exportJSON) {
          UI.toast('Backup 服务未就绪', 'danger'); return;
        }
        UI.toast('正在生成备份...', 'success');
        Promise.resolve(global.Backup.exportJSON()).then(function (r) {
          if (r && r.ok) UI.toast('已导出：' + r.filename, 'success');
        }).catch(function (e) {
          UI.toast('导出失败：' + (e && e.message ? e.message : '未知错误'), 'danger');
        });
      }
    }, '📤 导出全部数据（JSON）');

    var importBtn = UI.el('button', {
      class: 'btn btn-warning',
      style: { marginBottom: '0.4rem' },
      onclick: function () {
        if (!global.Backup || !global.Backup.pickAndImport) {
          UI.toast('Backup 服务未就绪', 'danger'); return;
        }
        UI.confirm('导入 JSON 将【覆盖式】替换当前所有数据，确定继续？建议先导出一份备份。').then(function (yes) {
          if (!yes) return;
          Promise.resolve(global.Backup.pickAndImport()).then(function (r) {
            if (r && r.ok) {
              var statStr = Object.keys(r.stats || {}).map(function (k) { return k + ':' + r.stats[k]; }).join(', ');
              UI.toast('导入成功：' + statStr, 'success');
              // 重新 seedAt 等，让种子标记有效
              setTimeout(function () { global.location.reload(); }, 1200);
            }
          }).catch(function (e) {
            UI.toast('导入失败：' + (e && e.message ? e.message : '未知错误'), 'danger');
          });
        });
      }
    }, '📥 导入数据（覆盖式）');

    var resetSeedBtn = UI.el('button', {
      class: 'btn btn-danger',
      style: { marginTop: '0.4rem', display: 'block' },
      onclick: function () {
        UI.confirm('重新灌种子数据将清空并重建所有集合，确定？').then(function (yes) {
          if (!yes) return;
          var sa = global.StorageAdapter && global.StorageAdapter.getInstance();
          if (!sa || typeof sa.seed !== 'function') { UI.toast('StorageAdapter 未就绪', 'danger'); return; }
          Promise.resolve(sa.seed(true)).then(function (r) {
            UI.toast(r && r.ok ? '种子重灌成功' : '种子重灌失败', r && r.ok ? 'success' : 'danger');
            setTimeout(function () { global.location.reload(); }, 800);
          }).catch(function (e) {
            UI.toast('种子重灌失败：' + (e && e.message ? e.message : '未知错误'), 'danger');
          });
        });
      }
    }, '🔄 重新灌种子数据（清空数据库）');

    var dataCard = UI.el('div', { class: 'card' }, [
      UI.el('p', { class: 'card-subtitle', style: { marginTop: 0, marginBottom: '0.6rem' } },
        '提示：也可直接在控制台使用 window.Backup.exportJSON() / Backup.pickAndImport()。'),
      exportBtn, importBtn, resetSeedBtn
    ]);

    // 其余项继续占位
    var placeholder = empty('其他设置项开发中', '主题 / 字号 / 默认门店 等后续任务完善', '⚙️');

    return [head, dataCardTitle, dataCard, placeholder];
  };
  routes.me.accounts = function () {
    var c = UI.el('div', { class: 'page-wrap' });
    c.appendChild(pageTitle('员工账号', '管理员工、角色与权限'));
    delegate(c, 'meAccounts');
    return c;
  };
  routes.me.trash = function () {
    var c = UI.el('div', { class: 'page-wrap' });
    c.appendChild(pageTitle('回收站', '软删除的数据可在此恢复或彻底删除'));
    delegate(c, 'meTrash');
    return c;
  };

  // 404
  function render404(info) {
    return UI.el('div', { class: 'notfound' }, [
      UI.el('div', { class: 'notfound-code' }, '404'),
      UI.el('div', { class: 'notfound-text' }, (info ? (info + ' · ') : '') + '页面不存在或尚未开发')
    ]);
  }

  // 递归查路由表
  function resolveRoute(parts) {
    var node = routes;
    var lastIdx = -1;
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (node && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, seg)) {
        node = node[seg];
        lastIdx = i;
      } else {
        break;
      }
    }
    // node 可能是对象（带 render / public），也可能是直接函数
    var renderer = null, isPublic = false;
    if (typeof node === 'function') {
      renderer = node;
    } else if (node && typeof node.render === 'function') {
      renderer = node.render;
      isPublic = !!node.public;
    }
    var sub = parts.slice(lastIdx + 1);
    return { renderer: renderer, sub: sub, isPublic: isPublic };
  }

  // ========== 路由执行 ==========
  function router() {
    var info = parseHash();
    var parts = [info.name].concat(info.sub).filter(Boolean);

    // 1) 未登录保护
    var loggedIn = Auth.isLoggedIn();
    var wantLogin = info.name === 'login';

    if (!loggedIn && !wantLogin) {
      // 未登录 → 强制去 login
      if (global.location.hash !== '#/login') {
        global.location.hash = '#/login';
        return;
      }
    }
    if (loggedIn && wantLogin) {
      // 已登录但访问 login → 跳 dashboard
      global.location.hash = '#/dashboard';
      return;
    }

    // 2) 无路由 / 空
    if (!info.name) {
      global.location.hash = loggedIn ? '#/dashboard' : '#/login';
      return;
    }

    // 3) 解析路由
    var resolved = resolveRoute(parts);
    var out;
    if (!resolved.renderer) {
      out = render404('路径 ' + info.path);
    } else {
      try {
        out = resolved.renderer(resolved.sub, {});
      } catch (e) {
        out = render404('渲染异常：' + (e && e.message));
      }
    }

    // 4) 写 #view
    if ($view) {
      $view.innerHTML = '';
      appendMany($view, out);
      // 滚回顶部
      if ($view.scrollTop !== 0) $view.scrollTop = 0;
    }

    // 5) tabbar 高亮 & 显示/隐藏
    updateTabbarHighlight(info.name);
    toggleTabbar(loggedIn && !wantLogin);

    // 6) 同步顶栏用户名
    syncUserChip();
  }

  function appendMany(root, out) {
    if (out == null) return;
    if (Array.isArray(out)) { out.forEach(function (x) { appendMany(root, x); }); return; }
    if (out instanceof Node) { root.appendChild(out); return; }
    // 兜底字符串
    root.appendChild(document.createTextNode(String(out)));
  }

  // ========== Tabbar 控制 ==========
  function updateTabbarHighlight(name) {
    var tabbar = document.getElementById('tabbar');
    if (!tabbar) return;
    // 底部 4 Tab：dashboard/features/stats/me；如果当前 name 是 customer/optometry/order/inventory/purchase 则归类到 features
    var map = {
      customer: 'features', optometry: 'features', order: 'features',
      inventory: 'features', purchase: 'features'
    };
    var key = TAB_ROUTES.indexOf(name) >= 0 ? name : (map[name] || null);
    var items = tabbar.querySelectorAll('.tab-item');
    items.forEach(function (it) {
      var r = it.getAttribute('data-route');
      if (r === key) it.classList.add('is-active');
      else it.classList.remove('is-active');
    });
  }
  function toggleTabbar(show) {
    var tabbar = document.getElementById('tabbar');
    if (!tabbar) return;
    tabbar.style.display = show ? '' : 'none';
  }

  // ========== 顶栏用户 Chip ==========
  function syncUserChip() {
    var u = Auth.currentUser();
    var nameEl = document.getElementById('userName');
    if (nameEl) nameEl.textContent = u ? u.name : '未登录';
  }

  // ========== 启动 ==========
  function init() {
    $view = document.getElementById('view');
    UI.applyPrefs();

    // 顶栏按钮
    var themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) themeBtn.addEventListener('click', function () { UI.theme.toggle(); });
    var fontBtn = document.getElementById('fontToggleBtn');
    if (fontBtn) fontBtn.addEventListener('click', function () { UI.font.next(); });
    var storeBtn = document.getElementById('storeSelectorBtn');
    if (storeBtn) storeBtn.addEventListener('click', function () { UI.toast('门店选择器占位', 'warning'); });
    var userChipBtn = document.getElementById('userChipBtn');
    if (userChipBtn) userChipBtn.addEventListener('click', function () {
      if (Auth.isLoggedIn()) global.location.hash = '#/me';
      else global.location.hash = '#/login';
    });

    // hash 路由绑定
    window.addEventListener('hashchange', router);

    // 初始跳转
    var hash = global.location.hash;
    var info = parseHash();
    var loggedIn = Auth.isLoggedIn();
    if (!hash || !info.name) {
      global.location.hash = loggedIn ? '#/dashboard' : '#/login';
    } else if (!loggedIn && info.name !== 'login') {
      global.location.hash = '#/login';
    } else {
      router();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);
