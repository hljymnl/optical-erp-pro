/**
 * pages/customer-form.js —— 客户表单页（新增 / 编辑）
 * 暴露 window.Pages.customerForm(container, id=null)
 * 依赖顺序：ui.js → storage/adapter.js → services/auth.js → services/customer.js → pages/customer-form.js
 */
(function (global) {
  'use strict';

  var UI = global.UI;
  var Customer = global.Customer;
  var Auth = global.Auth;

  function pageTitle(title, sub) {
    return UI.el('div', { class: 'page-head' }, [
      UI.el('h1', { class: 'page-title' }, title),
      sub ? UI.el('p', { class: 'page-sub' }, sub) : null
    ]);
  }

  function _currentStoreId() {
    if (Auth && typeof Auth.currentUser === 'function') {
      var u = Auth.currentUser();
      if (u && u.storeId) return u.storeId;
    }
    return 'store_main';
  }

  function _storeOptions() {
    // 根据 stores 表取门店，若不可用则返回默认
    var defaultStore = _currentStoreId();
    try {
      var StorageAdapter = global.StorageAdapter;
      if (StorageAdapter && typeof StorageAdapter.getInstance === 'function') {
        var ad = StorageAdapter.getInstance();
        var r = ad.list('stores');
        var items = (r && r.items) || [];
        if (items.length > 0) {
          return items.map(function (s) {
            return { id: s.id, name: s.name, code: s.code };
          });
        }
      }
    } catch (e) {}
    return [{ id: defaultStore, name: '默认门店', code: '' }];
  }

  function customerForm(container, id) {
    container = container || global.document.getElementById('view');
    if (!container) return;
    container.innerHTML = '';

    var isEdit = !!id;
    var editingId = id || null;

    // 取现有数据（若编辑）
    var existing = null;
    if (isEdit) {
      try {
        existing = Customer.get(editingId);
      } catch (e) {
        UI.toast('读取客户失败：' + (e.message || e), 'danger');
      }
      if (!existing) {
        container.appendChild(pageTitle('客户不存在', 'id=' + editingId));
        container.appendChild(UI.el('div', { class: 'card' }, [
          UI.el('div', { class: 'empty' }, [
            UI.el('div', { class: 'empty-icon' }, '⚠️'),
            UI.el('div', { class: 'empty-title' }, '客户档案未找到或已删除'),
            UI.el('button', {
              class: 'btn btn-primary',
              style: { marginTop: '1rem' },
              onclick: function () { if (global.location) global.location.hash = '#/customer/customers'; }
            }, '返回列表')
          ])
        ]));
        return;
      }
    }

    var titlePage = pageTitle(
      isEdit ? '编辑客户' : '新增客户',
      isEdit ? ('客户 ID：' + editingId) : '录入客户基本信息，姓名与手机必填'
    );

    // ===== 表单字段 =====
    var nameInput = UI.el('input', {
      class: 'form-input', type: 'text', placeholder: '请输入姓名',
      value: existing ? existing.name : '', maxlength: '20'
    });
    var nameError = UI.el('div', { class: 'form-error', style: { display: 'none' } }, '');

    var genderSelect = UI.el('select', { class: 'form-select' }, [
      UI.el('option', { value: '' }, '请选择性别'),
      UI.el('option', { value: '男', attrs: { selected: existing && existing.gender === '男' ? 'selected' : null } }, '男'),
      UI.el('option', { value: '女', attrs: { selected: existing && existing.gender === '女' ? 'selected' : null } }, '女'),
      UI.el('option', { value: '未知', attrs: { selected: existing && existing.gender === '未知' ? 'selected' : null } }, '未知')
    ]);
    var genderError = UI.el('div', { class: 'form-error', style: { display: 'none' } }, '');

    var birthdayInput = UI.el('input', {
      class: 'form-input', type: 'date',
      value: existing ? (existing.birthday || '') : ''
    });

    var phoneInput = UI.el('input', {
      class: 'form-input', type: 'tel', placeholder: '请输入 11 位手机号',
      maxlength: '11', inputmode: 'numeric',
      value: existing ? (existing.phone || '') : ''
    });
    var phoneError = UI.el('div', { class: 'form-error', style: { display: 'none' } }, '');

    var idCardInput = UI.el('input', {
      class: 'form-input', type: 'text', placeholder: '请输入身份证号（可选）',
      maxlength: '18',
      value: existing ? (existing.idCard || '') : ''
    });

    var builtinSources = ['门店', '推荐', '抖音', '美团', '大众点评', '朋友介绍', '广告', '其他'];
    var allSources = Customer ? Customer.getAllSources() : [];
    var sourceSet = Object.create(null);
    for (var i = 0; i < builtinSources.length; i++) sourceSet[builtinSources[i]] = true;
    for (var j = 0; j < allSources.length; j++) sourceSet[allSources[j]] = true;
    var sourceArr = Object.keys(sourceSet);
    var sourceOptions = [UI.el('option', { value: '' }, '请选择来源')]
      .concat(sourceArr.map(function (s) {
        var sel = existing && existing.source === s;
        return UI.el('option', { value: s, attrs: { selected: sel ? 'selected' : null } }, s);
      }));
    var sourceSelect = UI.el('select', { class: 'form-select' }, sourceOptions);

    // 标签（文本框回车追加 chip）
    var currentTags = (existing && Array.isArray(existing.tags)) ? existing.tags.slice() : [];
    var tagInput = UI.el('input', {
      class: 'form-input', type: 'text',
      placeholder: '输入标签后按回车追加，如：VIP、近视、散光',
      maxlength: '20'
    });
    var tagsRow = UI.el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.4rem', minHeight: '28px' } });

    function renderTags() {
      tagsRow.innerHTML = '';
      if (currentTags.length === 0) {
        tagsRow.appendChild(UI.el('span', { style: { fontSize: '0.75rem', color: 'var(--text-3)' } }, '暂无标签'));
        return;
      }
      for (var k = 0; k < currentTags.length; k++) {
        (function (tag, idx) {
          var chip = UI.el('span', {
            style: 'display:inline-flex;align-items:center;padding:0.2rem 0.25rem 0.2rem 0.6rem;border-radius:999px;font-size:0.75rem;background:var(--primary-soft);color:var(--primary);gap:0.3rem;'
          }, [
            UI.el('span', null, tag),
            UI.el('span', {
              style: 'cursor:pointer;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:var(--primary);color:#fff;font-size:0.7rem;line-height:1;',
              onclick: function () {
                currentTags.splice(idx, 1);
                renderTags();
              }
            }, '×')
          ]);
          tagsRow.appendChild(chip);
        })(currentTags[k], k);
      }
    }
    tagInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        var v = String(tagInput.value || '').trim();
        if (!v) return;
        if (currentTags.indexOf(v) < 0) {
          currentTags.push(v);
          renderTags();
        }
        tagInput.value = '';
      }
    });
    renderTags();

    // 初诊日期
    var firstVisitInput = UI.el('input', {
      class: 'form-input', type: 'date',
      value: existing ? (existing.firstVisitAt || '') : ''
    });

    // 归属门店
    var stores = _storeOptions();
    var storeOptions = stores.map(function (s) {
      var sel = (existing ? existing.storeId : _currentStoreId()) === s.id;
      return UI.el('option', { value: s.id, attrs: { selected: sel ? 'selected' : null } },
        s.name + (s.code ? '（' + s.code + '）' : ''));
    });
    var storeSelect = UI.el('select', { class: 'form-select' }, storeOptions);

    // 备注
    var remarkInput = UI.el('textarea', {
      class: 'form-textarea', placeholder: '备注信息（可选）',
      rows: '3'
    }, existing ? (existing.remark || '') : '');

    // 错误显示辅助
    function showErr(el, msg) {
      el.textContent = msg || '';
      el.style.display = msg ? 'block' : 'none';
    }

    // 保存按钮
    var submitBtn = UI.el('button', {
      class: 'btn btn-primary btn-block',
      type: 'button'
    }, isEdit ? '保存修改' : '保存并返回');

    var cancelBtn = UI.el('button', {
      class: 'btn btn-ghost btn-block',
      type: 'button',
      onclick: function () {
        if (global.location) global.location.hash = '#/customer/customers';
      }
    }, '取消');

    submitBtn.addEventListener('click', function () {
      var name = String(nameInput.value || '').trim();
      var gender = String(genderSelect.value || '').trim();
      var phone = String(phoneInput.value || '').trim();
      var idCard = String(idCardInput.value || '').trim();
      var birthday = birthdayInput.value || null;
      var source = sourceSelect.value || null;
      var firstVisitAt = firstVisitInput.value || null;
      var storeId = storeSelect.value || _currentStoreId();
      var remark = String(remarkInput.value || '').trim() || null;

      // 校验
      var hasErr = false;
      if (!name) { showErr(nameError, '姓名不能为空'); hasErr = true; }
      else showErr(nameError, '');
      if (!gender) { showErr(genderError, '请选择性别'); hasErr = true; }
      else showErr(genderError, '');
      if (!phone) { showErr(phoneError, '手机号不能为空'); hasErr = true; }
      else if (!/^1\d{10}$/.test(phone)) { showErr(phoneError, '请输入正确的 11 位手机号'); hasErr = true; }
      else showErr(phoneError, '');

      if (hasErr) {
        UI.toast('请检查必填项', 'warning');
        return;
      }

      var payload = {
        name: name, gender: gender, phone: phone,
        birthday: birthday, idCard: idCard,
        source: source, tags: currentTags.slice(),
        firstVisitAt: firstVisitAt, storeId: storeId, remark: remark
      };

      submitBtn.disabled = true;
      submitBtn.textContent = '保存中...';
      try {
        var result;
        if (isEdit) {
          result = Customer.update(editingId, payload);
          UI.toast('客户信息已更新', 'success');
        } else {
          result = Customer.create(payload);
          UI.toast('客户已创建', 'success');
        }
        if (result && result.id) {
          setTimeout(function () {
            if (global.location) global.location.hash = '#/customer/customers';
          }, 600);
        } else {
          submitBtn.disabled = false;
          submitBtn.textContent = isEdit ? '保存修改' : '保存并返回';
        }
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = isEdit ? '保存修改' : '保存并返回';
        var msg = (err && err.message) ? err.message : '保存失败';
        if (msg.indexOf('手机号') >= 0) {
          showErr(phoneError, msg);
        }
        UI.toast(msg, 'danger');
      }
    });

    // 组装表单
    var form = UI.el('div', { class: 'card' }, [
      UI.el('div', { class: 'form' }, [
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '姓名 *'),
          nameInput,
          nameError
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '性别 *'),
          genderSelect,
          genderError
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '生日'),
          birthdayInput,
          UI.el('div', { class: 'form-tip' }, '用于自动计算年龄')
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '手机 *'),
          phoneInput,
          phoneError
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '身份证'),
          idCardInput,
          UI.el('div', { class: 'form-tip' }, '可选，用于会员实名与视力档案')
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '来源'),
          sourceSelect
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '标签'),
          tagInput,
          tagsRow,
          UI.el('div', { class: 'form-tip' }, '输入后回车追加，点击 × 可移除')
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '初诊日期'),
          firstVisitInput
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '归属门店'),
          storeSelect
        ]),
        UI.el('div', { class: 'form-item' }, [
          UI.el('label', { class: 'form-label' }, '备注'),
          remarkInput
        ]),
        UI.el('div', { class: 'btn-row' }, [
          cancelBtn,
          submitBtn
        ])
      ])
    ]);

    container.appendChild(titlePage);
    container.appendChild(form);
  }

  if (!global.Pages) global.Pages = {};
  global.Pages.customerForm = customerForm;

})(typeof window !== 'undefined' ? window : this);
