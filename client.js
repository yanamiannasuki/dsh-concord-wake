window.__ModuleLoader__.load({
  id: 'dsh-concord-wake',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    let createPortal = null;
    try {
      const reactDom = require('react-dom');
      if (reactDom && typeof reactDom.createPortal === 'function') createPortal = reactDom.createPortal;
    } catch {}
    const NS = 'dsh-concord-wake';
    const zh = {
      title: 'Concord 唤醒',
      master: '系统开关',
      masterHintOff: '总开关关闭：所有会话都不轮询；打开后才开始监听。',
      masterHintOn: '总开关已开：只有下方“启用”的会话会被唤醒。',
      enableLabel: '启用',
      aiHelp: '不知道怎么填？让 AI 读取仓库里的 AI-README.md 帮你配置。',
      agentIdPlaceholder: '<kind>:<name>',
      repoRootPlaceholder: 'C:\\path\\to\\workspace',
      enabled: '已启用',
      disabled: '已停用',
      noSubscriptions: '还没有注册会话。点击“注册新会话”添加一个。',
      register: '注册新会话',
      formTitle: '注册新会话',
      back: '返回',
      cancel: '取消',
      confirm: '确认',
      remove: '移除',
      reset: '重置计数并重新开启',
      limitReached: '已达上限',
      sessionArchived: '会话不可用（可能已归档）',
      pendingLabel: '条待投递',
      wakes: '唤醒',
      fieldSession: '会话（从列表选择或粘贴 session id）',
      fieldSessionPlaceholder: 'session-…',
      fieldLabel: '显示名称（可选）',
      fieldProvider: 'provider',
      fieldAgentId: 'agentId',
      fieldRepoRoot: 'repoRoot（Concord workspace 根目录的绝对路径）',
      sessionsLoading: '正在读取会话列表…',
      sessionsUnavailable: '无法读取会话列表，可以直接粘贴 session id。',
      sessionsError: '读取会话列表失败',
      chooseSession: '选择',
      noMatchingSessions: '没有匹配的会话',
      busy: '处理中…',
      resetConfirm: '重置计数并重新开启',
      unsubscribeConfirm: '该订阅还有待投递消息，移除会丢弃它们。继续？',
      limitHint: '每会话上限',
      unlimited: '无上限',
      configNote: '默认上限来自插件配置；每个会话可在上方单独修改（0 表示无上限）。',
      editLimit: '改上限',
      limitLabel: '唤醒上限（0 = 无上限；留空 = 用默认值）',
      save: '保存',
      invalidLimit: '请输入 0 到 100000 的整数',
      requestFailed: '请求失败',
      registerFailed: '注册失败',
      switchAria: '切换 Concord 唤醒',
      countFormat: '{n} / {cap}',
    };
    const en = {
      title: 'Concord wake',
      master: 'System switch',
      masterHintOff: 'Master switch is off: no conversation polls. Turn it on to listen.',
      masterHintOn: 'Master switch is on: only enabled conversations below are woken.',
      enableLabel: 'Enable',
      aiHelp: 'Not sure what to enter? Ask an AI to follow AI-README.md in this repository.',
      agentIdPlaceholder: '<kind>:<name>',
      repoRootPlaceholder: 'C:\\path\\to\\workspace',
      enabled: 'Enabled',
      disabled: 'Disabled',
      noSubscriptions: 'No conversations registered yet. Use “Register conversation” to add one.',
      register: 'Register conversation',
      formTitle: 'Register conversation',
      back: 'Back',
      cancel: 'Cancel',
      confirm: 'Confirm',
      remove: 'Remove',
      reset: 'Reset the count and re-enable',
      limitReached: 'Wake limit reached',
      sessionArchived: 'Conversation unavailable (possibly archived)',
      pendingLabel: 'pending',
      wakes: 'wakes',
      fieldSession: 'Conversation (pick from list or paste session id)',
      fieldSessionPlaceholder: 'session-...',
      fieldLabel: 'Display name (optional)',
      fieldProvider: 'provider',
      fieldAgentId: 'agentId',
      fieldRepoRoot: 'repoRoot (absolute path to the Concord workspace root)',
      sessionsLoading: 'Loading conversations…',
      sessionsUnavailable: 'Conversation list unavailable; you can paste a session id.',
      sessionsError: 'Failed to load conversations',
      chooseSession: 'Choose',
      noMatchingSessions: 'No matching conversations',
      busy: 'Working…',
      resetConfirm: 'Reset the count and re-enable',
      unsubscribeConfirm: 'This subscription has pending messages; removing it will discard them. Continue?',
      limitHint: 'Limit per conversation',
      unlimited: 'unlimited',
      configNote: 'The default limit comes from the plugin configuration; override it per conversation above (0 = unlimited).',
      editLimit: 'Edit limit',
      limitLabel: 'Wake limit (0 = unlimited; empty = default)',
      save: 'Save',
      invalidLimit: 'Enter an integer from 0 to 100000',
      requestFailed: 'Request failed',
      registerFailed: 'Registration failed',
      switchAria: 'Toggle Concord wake',
      countFormat: '{n} / {cap}',
    };

    function apiPath(path) {
      const relative = String(path).replace(/^\/+/, '');
      if (typeof document === 'undefined') return `/${relative}`;
      try {
        const url = new URL(relative, document.baseURI);
        return `${url.pathname}${url.search}`;
      } catch {
        return `/${relative}`;
      }
    }

    async function callApi(path, options) {
      const response = await fetch(apiPath(path), Object.assign({
        cache: 'no-store',
        credentials: 'same-origin',
      }, options || {}));
      let body = null;
      try { body = await response.json(); } catch {}
      if (!response.ok) {
        const error = new Error((body && body.error) || `HTTP ${response.status}`);
        error.code = body && body.code;
        error.status = response.status;
        throw error;
      }
      return body;
    }

    const S = {
      trigger: (wide) => ({
        display: 'flex',
        alignItems: 'center',
        justifyContent: wide ? 'flex-start' : 'center',
        gap: 6,
        width: wide ? '100%' : 'auto',
        minWidth: 0,
        padding: wide ? '6px 8px' : '6px',
        margin: 0,
        border: '1px solid transparent',
        borderRadius: 8,
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        font: 'inherit',
        fontSize: 12,
        lineHeight: '18px',
        cursor: 'pointer',
        textAlign: 'left',
      }),
      panel: {
        position: 'fixed',
        width: 340,
        maxHeight: 'min(70vh, 560px)',
        overflowY: 'auto',
        zIndex: 10000,
        background: 'var(--dsw-alias-bg-overlay)',
        color: 'var(--dsw-alias-label-primary)',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 12,
        boxShadow: '0 10px 30px rgba(0,0,0,0.18)',
        padding: 10,
        fontFamily: 'inherit',
        fontSize: 13,
        lineHeight: 1.45,
        boxSizing: 'border-box',
      },
      header: {
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 8, padding: '2px 2px 8px',
      },
      headerTitle: { fontWeight: 600, fontSize: 13 },
      hint: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, margin: '4px 2px' },
      error: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, margin: '4px 2px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
      row: { padding: '8px 4px', borderTop: '1px solid var(--dsw-alias-border-l1)', display: 'flex', gap: 8, alignItems: 'flex-start' },
      rowMain: { flex: 1, minWidth: 0 },
      rowTitle: { fontWeight: 500, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      rowSub: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      rowStatus: { color: 'var(--dsw-alias-state-warn-primary)', fontSize: 11.5, marginTop: 2, wordBreak: 'break-word' },
      rowError: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 11.5, marginTop: 2, wordBreak: 'break-word' },
      button: {
        appearance: 'none', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 7,
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        font: 'inherit', fontSize: 12, padding: '4px 10px', cursor: 'pointer',
      },
      primaryButton: {
        appearance: 'none', border: '1px solid transparent', borderRadius: 7,
        background: 'var(--dsw-alias-brand-primary)', color: '#fff',
        font: 'inherit', fontSize: 12, padding: '4px 10px', cursor: 'pointer',
      },
      linkButton: {
        appearance: 'none', border: 'none', background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)', font: 'inherit', fontSize: 11.5,
        padding: '2px 4px', cursor: 'pointer', textDecoration: 'underline',
      },
      input: {
        width: '100%', boxSizing: 'border-box', padding: '5px 7px', borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        font: 'inherit', fontSize: 12, marginTop: 2,
      },
      field: { marginBottom: 8 },
      fieldLabel: { display: 'block', color: 'var(--dsw-alias-label-secondary)', fontSize: 11.5 },
      sessionRow: { display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 },
      sessionList: {
        marginTop: 4, maxHeight: 200, overflowY: 'auto', overscrollBehavior: 'contain',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 6,
        background: 'var(--dsw-alias-bg-layer-1)',
      },
      sessionOption: {
        display: 'block', width: '100%', boxSizing: 'border-box', textAlign: 'left',
        border: 'none', borderBottom: '1px solid var(--dsw-alias-border-l1)',
        background: 'transparent', color: 'inherit', font: 'inherit',
        padding: '6px 8px', cursor: 'pointer',
      },
      sessionOptionTitle: { fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      sessionOptionId: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      footer: { borderTop: '1px solid var(--dsw-alias-border-l1)', marginTop: 4, paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 },
      actionRow: { display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end', marginTop: 6 },
      confirmBox: { padding: '10px 4px', borderTop: '1px solid var(--dsw-alias-border-l1)' },
    };

    function Switch(props) {
      const checked = props.checked === true;
      return h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked ? 'true' : 'false',
        'aria-label': props.label || '',
        title: props.title || props.label || '',
        disabled: props.disabled === true,
        onClick: props.onToggle,
        style: {
          position: 'relative', flex: '0 0 auto', width: 30, height: 18, padding: 0,
          border: 'none', borderRadius: 9,
          background: checked ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)',
          cursor: props.disabled === true ? 'default' : 'pointer',
          transition: 'background 0.15s',
        },
      }, h('span', {
        style: {
          position: 'absolute', top: 2, left: checked ? 14 : 2, width: 14, height: 14,
          borderRadius: '50%', background: '#fff', transition: 'left 0.15s',
        },
      }));
    }

    function Icon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 16, height: 16, fill: 'currentColor',
        'aria-hidden': true, style: { flex: '0 0 auto' },
      }, h('path', {
        d: 'M12 2.8a6.4 6.4 0 0 0-6.4 6.4v3.7c0 .8-.3 1.5-.9 2.1l-1 1c-.6.6-.2 1.7.7 1.7h15.2c.9 0 1.3-1.1.7-1.7l-1-1c-.6-.6-.9-1.3-.9-2.1V9.2A6.4 6.4 0 0 0 12 2.8Zm-2.6 17.4a2.6 2.6 0 0 0 5.2 0h-5.2Z',
      }));
    }

    function StatusDot(props) {
      const color = props.tone === 'ok' ? 'var(--dsw-alias-state-success-primary)'
        : props.tone === 'warn' ? 'var(--dsw-alias-state-warn-primary)'
          : props.tone === 'error' ? 'var(--dsw-alias-state-error-primary)'
            : 'var(--dsw-alias-state-idle-primary)';
      return h('span', {
        'aria-hidden': true,
        style: { width: 6, height: 6, borderRadius: '50%', background: color, flex: '0 0 auto', display: 'inline-block' },
      });
    }

    function toneOf(snapshot) {
      if (!snapshot || !snapshot.masterEnabled) return 'idle';
      const subs = snapshot.subscriptions || [];
      if (subs.some((s) => s.pausedReason && s.pausedReason !== 'max-wake-turns')) return 'error';
      if (subs.some((s) => s.pausedReason === 'max-wake-turns' || s.wakeLimitReached)) return 'warn';
      if (subs.some((s) => s.enabled)) return 'ok';
      return 'idle';
    }

    function formatCount(t, sub) {
      const cap = typeof sub.effectiveMaxWakeTurns === 'number' && sub.effectiveMaxWakeTurns > 0
        ? String(sub.effectiveMaxWakeTurns) : t('unlimited');
      return `${sub.wakeCount} / ${cap}`;
    }

    function ConcordWakeAction(props) {
      const t = props.t;
      const wide = props.wide !== false;
      const [open, setOpen] = React.useState(false);
      const [snapshot, setSnapshot] = React.useState(null);
      const [error, setError] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [view, setView] = React.useState('list');
      const [confirm, setConfirm] = React.useState(null);
      const [sessions, setSessions] = React.useState(null);
      const [sessionsError, setSessionsError] = React.useState('');
      const [limitEdit, setLimitEdit] = React.useState(null);
      const [sessionPicker, setSessionPicker] = React.useState(false);
      const [form, setForm] = React.useState({
        sessionId: '', label: '', provider: 'deepseek', agentId: '', repoRoot: '',
      });
      const [position, setPosition] = React.useState({ left: 12, bottom: 12, maxHeight: 560 });
      const buttonRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const openRef = React.useRef(open);
      openRef.current = open;

      function computePosition() {
        const rect = buttonRef.current ? buttonRef.current.getBoundingClientRect() : null;
        if (!rect) return null;
        const margin = 8;
        const width = 340;
        const left = Math.max(margin, Math.min(rect.left, Math.max(margin, window.innerWidth - width - margin)));
        const bottom = Math.max(margin, window.innerHeight - rect.top + margin);
        const maxHeight = Math.max(200, Math.min(560, Math.round(rect.top - margin * 2)));
        return { left, bottom, maxHeight };
      }

      const refresh = React.useCallback(async () => {
        try {
          const data = await callApi('/concord-wake/state');
          setSnapshot(data);
          if (openRef.current) setError('');
        } catch (err) {
          if (openRef.current) setError(err && err.message ? err.message : t('requestFailed'));
        }
      }, [t]);

      React.useEffect(() => {
        refresh();
        const timer = setInterval(() => {
          if (openRef.current) refresh();
        }, 3000);
        return () => clearInterval(timer);
      }, [refresh]);

      React.useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          const target = event.target;
          if (buttonRef.current && buttonRef.current.contains(target)) return;
          if (panelRef.current && panelRef.current.contains(target)) return;
          setOpen(false);
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          if (confirm) setConfirm(null);
          else if (sessionPicker) setSessionPicker(false);
          else if (view === 'form') setView('list');
          else setOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);
        return () => {
          document.removeEventListener('mousedown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown, true);
        };
      }, [open, confirm, view, sessionPicker]);

      React.useEffect(() => {
        if (!open) return undefined;
        const onResize = () => {
          const next = computePosition();
          if (next) setPosition(next);
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
      }, [open]);

      async function postAction(action, data) {
        setBusy(true);
        setError('');
        try {
          const result = await callApi('/concord-wake/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({ action }, data || {})),
          });
          if (result && result.state) setSnapshot(result.state);
          return true;
        } catch (err) {
          setError(err && err.message ? err.message : t('requestFailed'));
          return false;
        } finally {
          setBusy(false);
        }
      }

      async function loadSessions() {
        setSessionsError('');
        try {
          const result = await callApi('/concord-wake/sessions');
          setSessions(result || { available: false, sessions: [] });
        } catch (err) {
          setSessions({ available: false, sessions: [] });
          setSessionsError(err && err.message ? err.message : t('sessionsError'));
        }
      }

      function openMenu() {
        if (!open) {
          const next = computePosition();
          if (next) setPosition(next);
          setView('list');
          setConfirm(null);
          setLimitEdit(null);
          setSessionPicker(false);
          setError('');
          refresh();
        }
        setOpen(!open);
      }

      const subs = snapshot && Array.isArray(snapshot.subscriptions) ? snapshot.subscriptions : [];
      const limitDefault = snapshot && snapshot.config ? snapshot.config.maxWakeTurns : null;

      function renderHeader() {
        const masterOn = !!(snapshot && snapshot.masterEnabled);
        return h('div', { style: S.header },
          h('div', { style: S.headerTitle }, t('title')),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11.5 } }, t('master')),
            h(Switch, {
              checked: masterOn, label: t('switchAria'), disabled: busy,
              onToggle: () => postAction('setMaster', { enabled: !masterOn }),
            }),
          ),
        );
      }

      function renderList() {
        const children = [renderHeader()];
        const masterOn = !!(snapshot && snapshot.masterEnabled);
        children.push(h('div', { key: 'masterHint', style: S.hint },
          masterOn ? t('masterHintOn') : t('masterHintOff')));
        if (error) children.push(h('div', { key: 'error', style: S.error }, error));
        if (!snapshot) {
          children.push(h('div', { key: 'loading', style: S.hint }, t('busy')));
        }
        if (snapshot && subs.length === 0) {
          children.push(h('div', { key: 'empty', style: S.hint }, t('noSubscriptions')));
        }
        const defaultLimit = snapshot && snapshot.config && typeof snapshot.config.maxWakeTurns === 'number'
          ? snapshot.config.maxWakeTurns : null;
        function mainBlock(sub, status) {
          return h('div', { key: 'main', style: S.rowMain },
            h('div', { style: S.rowTitle, title: sub.label || sub.sessionId }, sub.label || sub.sessionId),
            h('div', { style: S.rowSub, title: sub.sessionId }, sub.sessionId),
            h('div', { style: S.rowSub, title: sub.inbox && sub.inbox.repoRoot },
              `${sub.inbox ? sub.inbox.provider : ''} / ${sub.inbox ? sub.inbox.agentId : ''}`),
            h('div', { style: S.rowSub },
              `${t('wakes')}: ${formatCount(t, sub)} `,
              h('button', {
                type: 'button', style: S.linkButton, disabled: busy,
                onClick: () => setLimitEdit({
                  id: sub.id,
                  value: sub.maxWakeTurns === null || sub.maxWakeTurns === undefined ? '' : String(sub.maxWakeTurns),
                }),
              }, t('editLimit')),
            ),
            ...status,
          );
        }
        for (const sub of subs) {
          const status = [];
          if (sub.pausedReason === 'max-wake-turns' || sub.wakeLimitReached) {
            status.push(h('div', { key: 'limit', style: S.rowStatus }, t('limitReached')));
          } else if (sub.pausedReason === 'session-archived') {
            status.push(h('div', { key: 'arch', style: S.rowError }, t('sessionArchived')));
          } else if (sub.pausedReason) {
            status.push(h('div', { key: 'paused', style: S.rowError }, sub.pausedReason));
          }
          if (sub.pendingCount > 0) {
            status.push(h('div', { key: 'pending', style: S.rowSub }, `${sub.pendingCount} ${t('pendingLabel')}`));
          }
          if (!sub.enabled) {
            status.push(h('div', { key: 'off', style: S.rowSub }, t('disabled')));
          }
          if (sub.lastError && sub.lastError.message && sub.pausedReason !== 'session-archived') {
            status.push(h('div', { key: 'err', style: S.rowError, title: sub.lastError.message }, sub.lastError.message));
          }
          children.push(h('div', { key: sub.id, style: { padding: '0 4px' } },
            h('div', { style: Object.assign({}, S.row, { paddingLeft: 0, paddingRight: 0 }) },
              mainBlock(sub, status),
              h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 4 } },
                  h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11.5 } }, t('enableLabel')),
                  h(Switch, {
                    key: 'switch',
                    checked: sub.enabled === true,
                    label: `${sub.label || sub.sessionId} ${t('enabled')}`,
                    disabled: busy,
                    onToggle: () => {
                      if (sub.pausedReason === 'max-wake-turns' || sub.wakeLimitReached) {
                        setConfirm({ type: 'reset', id: sub.id, title: sub.label || sub.sessionId, text: t('resetConfirm') });
                      } else {
                        postAction('setEnabled', { id: sub.id, enabled: !sub.enabled });
                      }
                    },
                  }),
                ),
                h('button', {
                  type: 'button', style: S.linkButton, disabled: busy,
                  onClick: () => {
                    if (sub.pendingCount > 0) {
                      setConfirm({ type: 'unsubscribe', id: sub.id, title: sub.label || sub.sessionId, text: t('unsubscribeConfirm') });
                    } else {
                      postAction('unsubscribe', { id: sub.id });
                    }
                  },
                }, t('remove')),
              ),
            ),
            limitEdit && limitEdit.id === sub.id ? h('div', { key: 'limitEdit', style: S.confirmBox },
              h('label', { style: S.fieldLabel }, t('limitLabel')),
              h('input', {
                type: 'number', min: 0, step: 1, style: S.input,
                value: limitEdit.value,
                placeholder: defaultLimit === null ? '' : String(defaultLimit),
                onChange: (event) => setLimitEdit({ id: sub.id, value: event.target.value }),
              }),
              h('div', { style: S.actionRow },
                h('button', {
                  type: 'button', style: S.button, disabled: busy,
                  onClick: () => { setLimitEdit(null); setError(''); },
                }, t('cancel')),
                h('button', {
                  type: 'button', style: S.primaryButton, disabled: busy,
                  onClick: async () => {
                    const raw = String(limitEdit.value).trim();
                    let value = null;
                    if (raw !== '') {
                      const number = Number(raw);
                      if (!Number.isInteger(number) || number < 0 || number > 100000) {
                        setError(t('invalidLimit'));
                        return;
                      }
                      value = number;
                    }
                    const ok = await postAction('setLimit', { id: sub.id, maxWakeTurns: value });
                    if (ok) setLimitEdit(null);
                  },
                }, t('save')),
              ),
            ) : null,
          ));
        }
        if (limitDefault !== null && limitDefault !== undefined) {
          const shown = limitDefault > 0 ? String(limitDefault) : t('unlimited');
          children.push(h('div', { key: 'limitHint', style: S.hint }, `${t('limitHint')}: ${shown}. ${t('configNote')}`));
        }
        children.push(h('div', { key: 'footer', style: S.footer },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11.5 } },
              busy ? t('busy') : ''),
            h('button', {
              type: 'button', style: S.primaryButton, disabled: busy,
              onClick: () => { setError(''); setSessionPicker(false); setView('form'); loadSessions(); },
            }, t('register')),
          ),
        ));
        if (confirm) {
          children.push(h('div', { key: 'confirm', style: S.confirmBox },
            h('div', { style: { fontSize: 12.5, marginBottom: 8 } }, `${confirm.title}: ${confirm.text}`),
            h('div', { style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
              h('button', { type: 'button', style: S.button, disabled: busy, onClick: () => setConfirm(null) }, t('cancel')),
              h('button', {
                type: 'button', style: S.primaryButton, disabled: busy,
                onClick: async () => {
                  const current = confirm;
                  setConfirm(null);
                  if (current.type === 'reset') await postAction('reset', { id: current.id });
                  else if (current.type === 'unsubscribe') await postAction('unsubscribe', { id: current.id, force: true });
                },
              }, t('confirm')),
            ),
          ));
        }
        return h(React.Fragment, null, ...children);
      }

      function renderForm() {
        const list = sessions && Array.isArray(sessions.sessions) ? sessions.sessions : [];
        const query = form.sessionId.trim();
        const queryLower = query.toLowerCase();
        const exact = query !== '' && list.some((item) => item.sessionId === query);
        const filtered = query === '' || exact
          ? list
          : list.filter((item) => item.sessionId.toLowerCase().includes(queryLower)
            || (item.title || '').toLowerCase().includes(queryLower));
        const children = [
          h('div', { key: 'head', style: S.header },
            h('div', { style: S.headerTitle }, t('formTitle')),
            h('button', { type: 'button', style: S.linkButton, disabled: busy, onClick: () => { setView('list'); setError(''); } }, t('back')),
          ),
          h('div', { key: 'fieldSession', style: S.field },
            h('label', { style: S.fieldLabel, htmlFor: 'concord-wake-session' }, t('fieldSession')),
            h('div', { style: S.sessionRow },
              h('input', {
                id: 'concord-wake-session',
                style: Object.assign({}, S.input, { flex: 1, minWidth: 0, marginTop: 0 }),
                value: form.sessionId, placeholder: t('fieldSessionPlaceholder'), autoComplete: 'off',
                onFocus: () => setSessionPicker(true),
                onClick: () => setSessionPicker(true),
                onKeyDown: (event) => { if (event.key === 'Escape') setSessionPicker(false); },
                onChange: (event) => {
                  setForm(Object.assign({}, form, { sessionId: event.target.value }));
                  setSessionPicker(true);
                },
              }),
              h('button', {
                type: 'button', disabled: busy,
                style: Object.assign({}, S.button, { padding: '5px 8px', lineHeight: 1 }),
                title: t('chooseSession'), 'aria-label': t('chooseSession'),
                'aria-expanded': sessionPicker ? 'true' : 'false',
                onClick: () => setSessionPicker(!sessionPicker),
              }, '▾'),
            ),
            sessionPicker && sessions && sessions.available !== false
              ? h('div', { role: 'listbox', 'aria-label': t('fieldSession'), style: S.sessionList },
                ...filtered.slice(0, 500).map((item) => h('button', {
                  key: item.sessionId, type: 'button', role: 'option', title: item.sessionId,
                  style: S.sessionOption,
                  onClick: () => {
                    setForm(Object.assign({}, form, { sessionId: item.sessionId }));
                    setSessionPicker(false);
                  },
                },
                  h('div', { style: S.sessionOptionTitle }, item.title || item.sessionId),
                  h('div', { style: S.sessionOptionId }, item.sessionId),
                )),
                filtered.length === 0 ? h('div', { style: S.hint }, t('noMatchingSessions')) : null,
              )
              : null,
            sessions === null ? h('div', { style: S.hint }, t('sessionsLoading')) : null,
            sessions && sessions.available === false
              ? h('div', { style: S.hint }, sessionsError || t('sessionsUnavailable'))
              : null,
          ),
          h('div', { key: 'label', style: S.field },
            h('label', { style: S.fieldLabel, htmlFor: 'concord-wake-label' }, t('fieldLabel')),
            h('input', {
              id: 'concord-wake-label', style: S.input, value: form.label,
              onChange: (event) => setForm(Object.assign({}, form, { label: event.target.value })),
            }),
          ),
          h('div', { key: 'provider', style: S.field },
            h('label', { style: S.fieldLabel, htmlFor: 'concord-wake-provider' }, t('fieldProvider')),
            h('input', {
              id: 'concord-wake-provider', style: S.input, value: form.provider,
              onChange: (event) => setForm(Object.assign({}, form, { provider: event.target.value })),
            }),
          ),
          h('div', { key: 'agentId', style: S.field },
            h('label', { style: S.fieldLabel, htmlFor: 'concord-wake-agent' }, t('fieldAgentId')),
            h('input', {
              id: 'concord-wake-agent', style: S.input, value: form.agentId,
              placeholder: t('agentIdPlaceholder'),
              onChange: (event) => setForm(Object.assign({}, form, { agentId: event.target.value })),
            }),
          ),
          h('div', { key: 'repoRoot', style: S.field },
            h('label', { style: S.fieldLabel, htmlFor: 'concord-wake-repo' }, t('fieldRepoRoot')),
            h('input', {
              id: 'concord-wake-repo', style: S.input, value: form.repoRoot,
              placeholder: t('repoRootPlaceholder'),
              onChange: (event) => setForm(Object.assign({}, form, { repoRoot: event.target.value })),
            }),
          ),
          h('div', { key: 'aiHelp', style: S.hint }, t('aiHelp')),
        ];
        if (error) children.push(h('div', { key: 'error', style: S.error }, error));
        children.push(h('div', { key: 'actions', style: S.actionRow },
          h('button', { type: 'button', style: S.button, disabled: busy, onClick: () => { setView('list'); setError(''); } }, t('cancel')),
          h('button', {
            type: 'button', style: S.primaryButton, disabled: busy,
            onClick: async () => {
              const ok = await postAction('subscribe', {
                sessionId: form.sessionId.trim(),
                label: form.label.trim(),
                inbox: {
                  provider: form.provider.trim(),
                  agentId: form.agentId.trim(),
                  repoRoot: form.repoRoot.trim(),
                },
              });
              if (ok) {
                setForm({ sessionId: '', label: '', provider: 'deepseek', agentId: '', repoRoot: '' });
                setView('list');
              }
            },
          }, t('register')),
        ));
        return h(React.Fragment, null, ...children);
      }

      const tone = toneOf(snapshot);
      const trigger = h('button', {
        ref: buttonRef,
        type: 'button',
        style: S.trigger(wide),
        title: t('title'),
        'aria-label': t('title'),
        'aria-haspopup': 'dialog',
        'aria-expanded': open ? 'true' : 'false',
        onClick: openMenu,
      },
        h(Icon, null),
        wide ? h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, t('title')) : null,
        h(StatusDot, { tone }),
      );

      if (!open) return trigger;
      const panel = h('div', {
        ref: panelRef,
        role: 'dialog',
        'aria-label': t('title'),
        style: Object.assign({}, S.panel, {
          left: position.left,
          bottom: position.bottom,
          maxHeight: typeof position.maxHeight === 'number' ? position.maxHeight : S.panel.maxHeight,
        }),
      }, view === 'form' ? renderForm() : renderList());
      const portal = createPortal && typeof document !== 'undefined'
        ? createPortal(panel, document.body)
        : panel;
      return h(React.Fragment, null, trigger, portal);
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const hasLocale = ctx.locale && typeof ctx.locale.register === 'function';
        if (hasLocale) {
          ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'concord-wake locale');
        }
        const t = hasLocale && typeof ctx.locale.bind === 'function'
          ? ctx.locale.bind(NS)
          : (key) => (zh[key] !== undefined ? zh[key] : (en[key] !== undefined ? en[key] : key));
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'concord-wake',
          order: 20,
          label: () => t('title'),
        }, (slotProps) => h(ConcordWakeAction, Object.assign({}, slotProps || {}, { t }))));
      },
    };
  },
});
